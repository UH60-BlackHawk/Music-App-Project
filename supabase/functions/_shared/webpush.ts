// Web Push (RFC 8030) with VAPID sign-in (RFC 8292) and aes128gcm payload encryption (RFC 8291), written on
// WebCrypto so it runs unchanged on Deno (Supabase Edge Functions) and Node (tests). No outside library.
// Apple's push service (iPhone home-screen apps), Google's (Chrome/Android) and Mozilla's all speak this protocol.

export interface PushSubscriptionKeys { endpoint: string; p256dh: string; auth: string }
/** The server's VAPID key pair: the public key in raw form, the private key as a JWK. */
export interface VapidKeys { publicKey: string; privateJwk: JsonWebKey }

const enc = new TextEncoder()

export const b64url = (bytes: Uint8Array): string => {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export const fromB64url = (s: string): Uint8Array => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}
const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let i = 0
  for (const p of parts) { out.set(p, i); i += p.length }
  return out
}
const hmac = async (key: Uint8Array, data: Uint8Array) => {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data))
}

/** A new VAPID key pair (made once, then kept in the database). */
export async function generateVapidKeys(): Promise<VapidKeys> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  return { publicKey: b64url(raw), privateJwk: await crypto.subtle.exportKey('jwk', pair.privateKey) }
}

/** The VAPID header value: a short-lived ES256 token for the push service's origin, plus our public key. */
export async function vapidAuthorization(endpoint: string, keys: VapidKeys, subject: string, now = Date.now()): Promise<string> {
  const header = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = b64url(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })))
  const key = await crypto.subtle.importKey('jwk', keys.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  // WebCrypto's ECDSA signature is already the 64-byte r||s form that JWTs use.
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${header}.${claims}`)))
  return `vapid t=${header}.${claims}.${b64url(sig)}, k=${keys.publicKey}`
}

/** Encrypts `payload` for one browser subscription (RFC 8291, a single aes128gcm record). */
export async function encryptPayload(sub: PushSubscriptionKeys, payload: Uint8Array): Promise<Uint8Array> {
  const uaPublic = fromB64url(sub.p256dh)
  const authSecret = fromB64url(sub.auth)
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey))
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256))
  // HKDF steps, done with HMAC so they read like the RFC.
  const prkKey = await hmac(authSecret, ecdh)
  const ikm = (await hmac(prkKey, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic, new Uint8Array([1])))).slice(0, 32)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const prk = await hmac(salt, ikm)
  const cek = (await hmac(prk, concat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16)
  const nonce = (await hmac(prk, concat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12)
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(payload, new Uint8Array([2]))))
  const rs = new Uint8Array(4)
  new DataView(rs.buffer).setUint32(0, 4096)
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, sealed)
}

/** Push services Aux will send to. Anything else is refused, so a subscription can't point the server at another site. */
export const PUSH_HOSTS = [/^web\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/]
export const isPushEndpoint = (endpoint: string, hosts = PUSH_HOSTS) => {
  try { const u = new URL(endpoint); return u.protocol === 'https:' && hosts.some((h) => h.test(u.hostname)) } catch { return false }
}

/**
 * Sends one notification. Returns the push service's status: 201 means accepted; 404 or 410 means the
 * subscription is gone (the student turned notifications off or removed the app) and should be deleted.
 */
export async function sendPush(sub: PushSubscriptionKeys, message: unknown, keys: VapidKeys, subject: string, fetchFn: typeof fetch = fetch): Promise<number> {
  const body = await encryptPayload(sub, enc.encode(JSON.stringify(message)))
  const res = await fetchFn(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidAuthorization(sub.endpoint, keys, subject),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(24 * 3600),
      Urgency: 'high',
    },
    body,
  })
  if (res.status >= 400) console.error(`push ${res.status} from ${new URL(sub.endpoint).hostname}: ${(await res.text().catch(() => '')).slice(0, 300)}`)
  return res.status
}

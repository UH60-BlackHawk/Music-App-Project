// Message notifications (the `push` server function). Runtime-agnostic like handlers.ts: the Supabase wrapper
// (../push/index.ts) and the local test bridge both call pushAction with their own database and fetch.
//
//   key          -> the server's public VAPID key (made on first use and kept in server_keys)
//   subscribe    -> remember this phone/browser for the signed-in student (push_subscriptions)
//   unsubscribe  -> forget it
//   notify       -> the sender's app calls this right after sending songs: each new message (from them, to
//                   someone, under 10 minutes old, not notified yet) is notified once, to every device the
//                   recipient turned notifications on for
import { UserError, type Db } from './db.ts'
import { generateVapidKeys, isPushEndpoint, PUSH_HOSTS, sendPush, type PushSubscriptionKeys, type VapidKeys } from './webpush.ts'

export interface PushCtx {
  uid: string
  db: Db
  fetch?: typeof fetch
  /** Who the push services can contact about our notifications (VAPID `sub`): the app's address, never a person's email. */
  subject?: string
  /** Allowed push service hosts (tests use a stand-in). */
  hosts?: RegExp[]
}

export const APP_URL = 'https://music-app-project-psl3.vercel.app'

async function vapidKeys(db: Db): Promise<VapidKeys> {
  const saved = await db.serverKey('vapid') as VapidKeys | null
  if (saved) return saved
  // First use: make a key pair. If two requests race, the first one saved wins and both use it.
  await db.saveServerKey('vapid', await generateVapidKeys())
  return await db.serverKey('vapid') as VapidKeys
}

const str = (v: unknown, max: number) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null)

export async function pushAction(body: Record<string, unknown>, ctx: PushCtx): Promise<unknown> {
  const { uid, db } = ctx
  const hosts = ctx.hosts ?? PUSH_HOSTS
  switch (body.action) {
    case 'key':
      return { publicKey: (await vapidKeys(db)).publicKey }
    case 'subscribe': {
      const endpoint = str(body.endpoint, 2000), p256dh = str(body.p256dh, 200), auth = str(body.auth, 100)
      if (!endpoint || !p256dh || !auth) throw new UserError('That notification subscription is incomplete.')
      if (!isPushEndpoint(endpoint, hosts)) throw new UserError('Notifications from that browser aren’t supported.')
      await db.savePushSubscription(uid, { endpoint, p256dh, auth })
      return { ok: true }
    }
    case 'unsubscribe': {
      const endpoint = str(body.endpoint, 2000)
      if (endpoint) await db.deletePushSubscription(endpoint, uid)
      return { ok: true }
    }
    case 'notify': {
      const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === 'string').slice(0, 50) : []
      if (!ids.length) return { sent: 0 }
      const messages = await db.claimNewMessages(uid, ids)
      if (!messages.length) return { sent: 0 }
      const keys = await vapidKeys(db)
      const sender = await db.displayName(uid)
      let sent = 0
      for (const m of messages) {
        const subs = await db.pushSubscriptions(m.toId)
        if (!subs.length) continue
        const song = await db.trackInfo(m.trackId)
        const message = {
          title: `${sender} sent you a song`,
          body: [song ? `${song.title} by ${song.artist}` : 'Tap to listen', m.note ? `“${m.note}”` : ''].filter(Boolean).join('\n'),
          url: `/#/messages/${uid}`,
          tag: `aux-msg-${uid}`,
        }
        for (const sub of subs) {
          const status = await sendPush(sub, message, keys, ctx.subject ?? APP_URL, ctx.fetch ?? fetch).catch((e) => { console.error(e); return 0 })
          if (status === 404 || status === 410) await db.deletePushSubscription(sub.endpoint)
          else if (status >= 200 && status < 300) sent++
        }
      }
      return { sent }
    }
    default:
      throw new UserError('Unknown action.')
  }
}

export type { PushSubscriptionKeys }

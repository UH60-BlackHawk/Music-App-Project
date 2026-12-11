/**
 * Notifications when someone sends you a song (live mode only).
 *
 * How it works: the student turns notifications on in Settings (iPhones only let an app ask after a tap). The
 * browser registers public/sw.js, asks permission and makes a push subscription signed with the server's public
 * key. The subscription goes to the `push` server function. When someone sends this student a song, the sender's
 * app asks the server to notify (notifyRecipients, called by live.ts after the message is saved), and the server
 * sends it through the phone's push service (Apple's for iPhones). sw.js shows it and opens the chat on tap.
 *
 * On iPhone this only works in the home-screen app (iOS 16.4+), not in a Safari tab.
 */
import { create } from 'zustand'
import { LIVE } from './mode'
import { remote } from './remote'

export type PushStatus =
  | 'unavailable'   // sample mode, or a browser without notifications
  | 'add-to-home'   // iPhone/iPad in a Safari tab: add Aux to the Home Screen first
  | 'denied'        // the student said no; only the phone's Settings can change that now
  | 'off'
  | 'on'

export const usePush = create<{ status: PushStatus; busy: boolean; error: string }>(() => ({ status: 'unavailable', busy: false, error: '' }))

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

const toKey = (b64: string) => {
  const raw = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}
const keysOf = (sub: PushSubscription) => {
  const j = sub.toJSON() as { endpoint: string; keys?: { p256dh?: string; auth?: string } }
  return { endpoint: j.endpoint, p256dh: j.keys?.p256dh ?? '', auth: j.keys?.auth ?? '' }
}

async function registration() {
  return navigator.serviceWorker.register('/sw.js', { scope: '/' }).then(() => navigator.serviceWorker.ready)
}

/** Works out the current state. On app start, also re-sends an existing subscription (push services can renew them). */
export async function startPush() {
  if (!LIVE || !remote) return
  if (!supported()) return usePush.setState({ status: isIos() && !installed() ? 'add-to-home' : 'unavailable' })
  // A tapped notification for an already-open app arrives as a message when the page can't be navigated directly.
  navigator.serviceWorker.addEventListener('message', (e) => {
    const url = (e.data as { type?: string; url?: string })?.type === 'open' ? (e.data as { url: string }).url : null
    if (url) location.hash = new URL(url, location.origin).hash
  })
  if (Notification.permission === 'denied') return usePush.setState({ status: 'denied' })
  if (Notification.permission !== 'granted') return usePush.setState({ status: 'off' })
  try {
    const sub = await (await registration()).pushManager.getSubscription()
    usePush.setState({ status: sub ? 'on' : 'off' })
    if (sub) await remote.invoke('push', { action: 'subscribe', ...keysOf(sub) })
  } catch (e) { console.warn('Aux notifications:', e) }
}

/** Turn notifications on: must be called from a tap (iPhones refuse to ask otherwise). */
export async function enablePush() {
  if (!remote) return
  usePush.setState({ busy: true, error: '' })
  try {
    const reg = await registration()
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') return usePush.setState({ status: permission === 'denied' ? 'denied' : 'off' })
    const { publicKey } = await remote.invoke('push', { action: 'key' }) as { publicKey: string }
    const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(publicKey) })
    await remote.invoke('push', { action: 'subscribe', ...keysOf(sub) })
    usePush.setState({ status: 'on' })
  } catch (e) {
    console.warn('Aux notifications:', e)
    usePush.setState({ error: 'Couldn’t turn on notifications. Check your connection and try again.' })
  } finally {
    usePush.setState({ busy: false })
  }
}

export async function disablePush() {
  if (!remote) return
  usePush.setState({ busy: true, error: '' })
  try {
    const sub = await (await registration()).pushManager.getSubscription()
    if (sub) {
      await remote.invoke('push', { action: 'unsubscribe', endpoint: sub.endpoint }).catch(() => {})
      await sub.unsubscribe()
    }
    usePush.setState({ status: 'off' })
  } catch (e) {
    console.warn('Aux notifications:', e)
    usePush.setState({ error: 'Couldn’t turn off notifications. Try again.' })
  } finally {
    usePush.setState({ busy: false })
  }
}

/** Called by live.ts once new messages are saved: the server notifies their recipients. Failures only log. */
export function notifyRecipients(ids: string[]) {
  if (!ids.length || !remote) return
  remote.invoke('push', { action: 'notify', ids }).catch((e) => console.warn('Aux notifications:', e))
}

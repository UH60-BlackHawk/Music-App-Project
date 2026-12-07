// For You candidates (live mode): ask the server to look up songs similar to what this student plays (Last.fm),
// then reload so they appear. The server decides how often it really runs (every few hours) and also fills in
// artists' genres. Students never see errors from this: For You still works from in-app data without it.
import { create } from 'zustand'
import { LIVE } from './mode'
import { remote } from './remote'
import { flush, reload, useLive } from './live'

/** `unavailable`: the server has no Last.fm API key yet (admins get a hint on Discover). */
export const useSuggestStatus = create<{ unavailable: boolean }>(() => ({ unavailable: false }))

let running: Promise<void> | null = null

export function refreshSuggestions(force = false): Promise<void> {
  if (!LIVE || !remote || !useLive.getState().user) return Promise.resolve()
  // Save any just-imported plays first, so the server sees them.
  return (running ??= flush().then(() => remote!.invoke<{ skipped?: boolean; suggested?: number; tagged?: number }>('lastfm', { action: 'suggest', force }))
    .then(async (r) => {
      useSuggestStatus.setState({ unavailable: false })
      if (!r?.skipped) await reload()
    })
    .catch((e) => {
      if ((e as { code?: string })?.code === 'lastfm_setup') useSuggestStatus.setState({ unavailable: true })
      else console.warn('For You suggestions failed', e)
    })
    .finally(() => { running = null }))
}

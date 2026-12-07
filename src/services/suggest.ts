// For You candidates (live mode): ask the server's music function to look up songs similar to what this
// student plays (Deezer) and artists' genres (MusicBrainz, then Deezer), then reload so they appear. The
// server decides how often it really runs (every few hours). Students never see errors from this: For You
// still works from in-app data without it.
import { LIVE } from './mode'
import { remote } from './remote'
import { flush, reload, useLive } from './live'

let running: Promise<void> | null = null

export function refreshSuggestions(force = false): Promise<void> {
  if (!LIVE || !remote || !useLive.getState().user) return Promise.resolve()
  // Save any just-imported plays first, so the server sees them.
  return (running ??= flush().then(() => remote!.invoke<{ skipped?: boolean; suggested?: number; tagged?: number }>('music', { action: 'suggest', force }))
    .then(async (r) => { if (!r?.skipped) await reload() })
    .catch((e) => { console.warn('For You suggestions failed', e) })
    .finally(() => { running = null }))
}

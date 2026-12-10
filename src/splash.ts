/**
 * The splash screen (#splash in index.html) shows from the first moment the page appears. Hide it once Aux has
 * something to show: after at least MIN_MS (so it doesn't just flash), with a fade. Never longer than MAX_MS,
 * so a slow connection shows the app's own "Connecting…" screen instead of a frozen splash.
 */
const MIN_MS = 700
const MAX_MS = 8000

let resolveGone: () => void
/** Resolves once the splash has faded out (the status bar keeps the splash's colour until then). */
export const splashGone = new Promise<void>((r) => { resolveGone = r })

let hiding = false
export function hideSplash() {
  if (hiding) return
  hiding = true
  const el = document.getElementById('splash')
  if (!el) { document.documentElement.classList.remove('booting'); return resolveGone() }
  setTimeout(() => {
    el.classList.add('gone')
    setTimeout(() => { el.remove(); document.documentElement.classList.remove('booting'); resolveGone() }, 400)
  }, Math.max(0, MIN_MS - performance.now()))
}

setTimeout(hideSplash, MAX_MS)

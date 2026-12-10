/**
 * The splash screen (#splash in index.html) shows from the first moment the page appears. Hide it once Aux has
 * something to show: after at least MIN_MS (so it doesn't just flash), with a fade. Never longer than MAX_MS,
 * so a slow connection shows the app's own "Connecting…" screen instead of a frozen splash.
 */
const MIN_MS = 700
const MAX_MS = 8000

let resolveLeaving: () => void
/** Resolves when the splash starts fading out. The status bar keeps the splash's navy until then, and changes to
 *  the theme's colour during the fade: changing it after the fade made the top strip blink (owner's recording). */
export const splashLeaving = new Promise<void>((r) => { resolveLeaving = r })

let hiding = false
export function hideSplash() {
  if (hiding) return
  hiding = true
  const el = document.getElementById('splash')
  if (!el) { document.documentElement.classList.remove('booting'); return resolveLeaving() }
  setTimeout(() => {
    el.classList.add('gone')
    resolveLeaving()
    setTimeout(() => { el.remove(); document.documentElement.classList.remove('booting') }, 400)
  }, Math.max(0, MIN_MS - performance.now()))
}

setTimeout(hideSplash, MAX_MS)

/**
 * The splash screen (#splash in index.html) shows from the first moment the page appears. Hide it once Aux has
 * something to show: after at least MIN_MS (so it doesn't just flash), with a fade. Never longer than MAX_MS,
 * so a slow connection shows the app's own "Connecting…" screen instead of a frozen splash.
 */
const MIN_MS = 700
const MAX_MS = 8000

let resolveLeaving: () => void
/** Resolves when the splash starts fading out. The status bar keeps the splash's white until then, and changes to
 *  the theme's colour during the fade: changing it after the fade made the top strip blink (owner's recording). */
export const splashLeaving = new Promise<void>((r) => { resolveLeaving = r })

/** The theme fonts load in the background (index.html); wait for them (at most 2.5 s) so text doesn't change
 *  font just after the splash fades. */
function fontsLoaded(): Promise<unknown> {
  const link = document.getElementById('fonts') as HTMLLinkElement | null
  const sheet = !link || link.dataset.loaded ? Promise.resolve()
    : new Promise((r) => { link.addEventListener('load', r, { once: true }); link.addEventListener('error', r, { once: true }) })
  return Promise.race([sheet.then(() => document.fonts?.ready), new Promise((r) => setTimeout(r, 2500))])
}

let hiding = false
export function hideSplash() {
  if (hiding) return
  hiding = true
  const el = document.getElementById('splash')
  if (!el) { document.documentElement.classList.remove('booting'); return resolveLeaving() }
  fontsLoaded().then(() => setTimeout(() => {
    el.classList.add('gone')
    resolveLeaving()
    setTimeout(() => { el.remove(); document.documentElement.classList.remove('booting') }, 400)
  }, Math.max(0, MIN_MS - performance.now())))
}

setTimeout(hideSplash, MAX_MS)

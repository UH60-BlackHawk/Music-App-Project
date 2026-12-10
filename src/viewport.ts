/**
 * The iPhone keyboard slides over the page instead of shrinking it, so a bottom sheet (song pickers, Share) ended
 * up under the keyboard. This keeps two CSS variables on <html> describing the part of the screen that's actually
 * visible: --vv-h (its height) and --vv-top (how far iOS has scrolled it). `.sheet-wrap` uses them to sit exactly
 * in that space, above the keyboard. Browsers without visualViewport keep the CSS fallbacks (the full screen).
 */
export function trackVisibleArea() {
  const vv = window.visualViewport
  if (!vv) return
  const root = document.documentElement.style
  let frame = 0
  const update = () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      root.setProperty('--vv-h', `${Math.round(vv.height)}px`)
      root.setProperty('--vv-top', `${Math.round(vv.offsetTop)}px`)
    })
  }
  vv.addEventListener('resize', update)
  vv.addEventListener('scroll', update)
  update()
}

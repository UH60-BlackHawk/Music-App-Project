// Makes the iPhone launch pictures in public/splash/ (shown while the home-screen app starts) and the matching
// <link> tags in index.html. Each picture is drawn from the splash markup and style in index.html itself, so the
// picture and the page's splash are identical and Aux takes over without a flicker.
// Run after changing anything between the splash markers in index.html:  node scripts/splash-images.cjs
// Needs Playwright (preinstalled in Claude's cloud container).
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..')
const html = path.join(root, 'index.html')
const source = fs.readFileSync(html, 'utf8')
const between = (name) => {
  const m = source.match(new RegExp(`<!-- splash ${name}: start -->([\\s\\S]*?)<!-- splash ${name}: end -->`))
  if (!m) throw new Error(`index.html is missing the "splash ${name}" markers`)
  return m[1]
}
const style = between('style'), markup = between('markup')
// Portrait iPhone screens: CSS width × height, pixel ratio, and the status bar height (the page starts below it,
// so the logo is centred in the space under it, exactly where the page's splash puts it).
const SCREENS = [
  [375, 667, 2, 20], // SE (2nd/3rd gen), 8
  [375, 812, 3, 44], // X, XS, 11 Pro, 12 mini, 13 mini
  [414, 896, 2, 48], // XR, 11
  [414, 896, 3, 44], // XS Max, 11 Pro Max
  [390, 844, 3, 47], // 12, 13, 14, 12 Pro, 13 Pro, 16e
  [428, 926, 3, 47], // 12 Pro Max, 13 Pro Max, 14 Plus
  [393, 852, 3, 59], // 14 Pro, 15, 15 Pro, 16
  [430, 932, 3, 59], // 14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus
  [402, 874, 3, 62], // 16 Pro, 17, 17 Pro
  [440, 956, 3, 62], // 16 Pro Max, 17 Pro Max
  [420, 912, 3, 68], // Air
]

;(async () => {
  fs.mkdirSync(path.join(root, 'public/splash'), { recursive: true })
  const browser = await chromium.launch()
  const links = []
  for (const [w, h, dpr, bar] of SCREENS) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr })
    // The page starts below the status bar, so draw its splash in the area under it (the transform makes the
    // wrapper the box that #splash's position: fixed fills).
    await page.setContent(`<html class="booting">${style}<style>body{margin:0}</style>
      <div style="position:fixed;top:${bar}px;left:0;right:0;bottom:0;transform:translateZ(0)">${markup}</div></html>`)
    await page.waitForFunction(() => [...document.images].every((i) => i.complete))
    const file = `${w}x${h}@${dpr}.png`
    await page.screenshot({ path: path.join(root, 'public/splash', file) })
    await page.close()
    links.push(`    <link rel="apple-touch-startup-image" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: portrait)" href="/splash/${file}" />`)
  }
  await browser.close()
  const start = '    <!-- splash images: start -->', end = '    <!-- splash images: end -->'
  let s = fs.readFileSync(html, 'utf8')
  const block = [start, ...links, end].join('\n')
  s = s.includes(start) ? s.replace(new RegExp(`${start}[\\s\\S]*?${end}`), block) : s.replace('SPLASH_LINKS', block)
  fs.writeFileSync(html, s)
  console.log(`Wrote ${links.length} launch pictures to public/splash/ and their tags to index.html`)
})()

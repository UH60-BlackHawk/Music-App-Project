import { useEffect, useLayoutEffect, useRef } from 'react'
import { HashRouter, NavLink, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { hideSplash, splashLeaving } from './splash'
import { useStore } from './store'
import { Icon } from './components/ui'
import { Wordmark } from './components/Brand'
import { useLive } from './services/live'
import Welcome from './screens/Welcome'
import Home from './screens/Home'
import Discover from './screens/Discover'
import Leaderboard from './screens/Leaderboard'
import Awards, { Ceremony } from './screens/Awards'
import Predictions from './screens/Predictions'
import Profile from './screens/Profile'
import { AlbumPage, TrackPage } from './screens/Detail'
import Recommend from './screens/Recommend'
import Settings from './screens/Settings'
import Admin from './screens/Admin'
import { MessageThread, MessagesList } from './screens/Messages'

const TABS = [
  ['/', 'home', 'Home'],
  ['/discover', 'compass', 'Discover'],
  ['/charts', 'chart', 'Charts'],
  ['/awards', 'trophy', 'NMAs'],
  ['/profile/me', 'user', 'Profile'],
] as const

// `?embed=1` drops the outer frame so Aux can be hosted inside another app's web view later.
const embed = new URLSearchParams(location.search).has('embed')

/** Like an app: a new screen opens at the top, and going back returns to where you were scrolled. */
function useScrollMemory() {
  const { key } = useLocation()
  const nav = useNavigationType()
  const saved = useRef(new Map<string, number>())
  const current = useRef(key)
  useEffect(() => {
    let frame = 0
    const onScroll = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => saved.current.set(current.current, window.scrollY)) }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame) }
  }, [])
  useLayoutEffect(() => {
    current.current = key
    window.scrollTo(0, nav === 'POP' ? saved.current.get(key) ?? 0 : 0)
  }, [key, nav])
}

/** Phones tint the status bar from theme-color: match the current theme's background (from when the white splash starts fading). */
function useThemeColor(theme: string) {
  useEffect(() => {
    let live = true
    splashLeaving.then(() => requestAnimationFrame(() => {
      if (!live) return
      const app = document.querySelector('.app')
      const meta = document.querySelector('meta[name="theme-color"]')
      const color = app && getComputedStyle(app).backgroundColor
      if (meta && color && color !== 'rgba(0, 0, 0, 0)') meta.setAttribute('content', color)
    }))
    return () => { live = false }
  }, [theme])
}

function Shell() {
  const { pathname } = useLocation()
  useScrollMemory()
  // The ceremony and chat threads are full-screen: no tab bar (a thread has its own composer there).
  const immersive = pathname.startsWith('/ceremony') || /^\/messages\/.+/.test(pathname)
  return (
    <div className={`app ${embed ? 'embed' : ''}`}>
      <main className="screen" key={pathname}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/discover" element={<Discover />} />
          <Route path="/charts" element={<Leaderboard />} />
          <Route path="/awards" element={<Awards />} />
          <Route path="/ceremony" element={<Ceremony />} />
          <Route path="/predictions" element={<Predictions />} />
          <Route path="/profile/:id" element={<Profile />} />
          <Route path="/track/:id" element={<TrackPage />} />
          <Route path="/album/:id" element={<AlbumPage />} />
          <Route path="/recommend/:id?" element={<Recommend />} />
          <Route path="/messages" element={<MessagesList />} />
          <Route path="/messages/:id" element={<MessageThread />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="*" element={<Home />} />
        </Routes>
      </main>
      {!immersive && (
        <nav className="nav" aria-label="Main">
          {TABS.map(([to, icon, label]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'on' : '')}>
              <Icon name={icon} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  )
}

export default function App() {
  const theme = useStore((s) => s.theme)
  const ready = useStore((s) => s.signedIn && s.onboarded)
  const connecting = useLive((s) => !s.ready)
  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])
  useThemeColor(theme)
  useEffect(() => { if (!connecting) hideSplash() }, [connecting])
  if (connecting) return <div className={`app ${embed ? 'embed' : ''}`}><div className="splash"><Wordmark size={56} /><p className="muted">Connecting…</p></div></div>
  return <HashRouter>{ready ? <Shell /> : <div className={`app ${embed ? 'embed' : ''}`}><Welcome /></div>}</HashRouter>
}

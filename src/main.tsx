import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { startSpotify } from './services/spotifySync'
import { startLive } from './services/live'
import { startLastfm } from './services/lastfm'
import { refreshSuggestions } from './services/suggest'
import { startPush } from './services/push'
import { useStore } from './store'
import { trackVisibleArea } from './viewport'
import './styles/themes.css'
import './styles/base.css'

trackVisibleArea()

// iPhones ignore the page's "no zooming" setting, so block their pinch gesture directly (apps don't pinch-zoom).
for (const type of ['gesturestart', 'gesturechange']) document.addEventListener(type, (e) => e.preventDefault(), { passive: false })

// Live mode: restore the session and load data from the backend (no-op in sample mode).
// Then finish a Spotify sign-in if one is in progress, refresh real listening data, and then For You's
// similar-song candidates (they're based on that listening).
void startLive().then(startLastfm).then(startSpotify).then(() => { void startPush(); return refreshSuggestions() })

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

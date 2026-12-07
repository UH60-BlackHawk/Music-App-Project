// Stand-ins for the Spotify and Last.fm APIs, for tests. `fakeFetch` answers like the real services for the
// requests Aux makes, checks credentials and Last.fm's request signature, and records every call.
import { md5 } from '../functions/_shared/md5.ts'

export const FAKE = { spotifyId: 'test-client', spotifySecret: 'test-secret', lastfmKey: 'test-lastfm-key', lastfmSecret: 'test-lastfm-secret', lastfmToken: 'a'.repeat(32), lastfmUser: 'maya_fm' }

const T = (id, name, artist, artistId, album, albumId, ms, rel = '2024-05-01') => ({ id, name, duration_ms: ms, artists: [{ id: artistId, name: artist }], album: { id: albumId, name: album, release_date: rel } })
export const SP_TRACKS = [
  T('6dOtVTDdiauQNBQEDOtlAB', 'Espresso', 'Sabrina Carpenter', 'spA1', "Short n' Sweet", 'spB1', 175000),
  T('1BxfuPKGuaTgP7aM0Bbdwr', 'Cruel Summer', 'Taylor Swift', 'spA2', 'Lover', 'spB2', 178000, '2019-08-23'),
  T('4xqrdfXkTW4T0RauPLv3WA', 'From The Start', 'Laufey', 'spA3', 'Bewitched', 'spB3', 169000, '2023-09-08'),
  T('2nLtzopw4rPReszdYBJU6h', 'Good Luck, Babe!', 'Chappell Roan', 'spA4', 'Good Luck, Babe!', 'spB4', 218000),
  T('6AI3ezQ4o3HUoP6Dhudph3', 'Not Like Us', 'Kendrick Lamar', 'spA5', 'Not Like Us', 'spB5', 274000),
  T('2plbrEY59IikOBgBGLjaoe', 'Juna', 'Clairo', 'spA6', 'Charm', 'spB6', 197000),
]
const SP_GENRES = { spA1: ['pop'], spA2: ['pop'], spA3: ['bedroom pop', 'jazz pop'], spA4: ['pop'], spA5: ['hip hop', 'west coast rap'], spA6: ['bedroom pop', 'indie pop'] }

// Last.fm scrobbles, newest first: a catalog song, a Spotify-matchable one, a Last.fm-only one, and one playing now.
export const SCROBBLES = (now) => [
  { name: 'From The Start', artist: { '#text': 'Laufey' }, album: { '#text': 'Bewitched' }, '@attr': { nowplaying: 'true' } },
  { name: 'Juna', artist: { '#text': 'Clairo' }, album: { '#text': 'Charm' }, date: { uts: String(Math.floor((now - 10 * 60e3) / 1000)) } },
  { name: 'From The Start', artist: { '#text': 'Laufey' }, album: { '#text': 'Bewitched' }, date: { uts: String(Math.floor((now - 25 * 60e3) / 1000)) } },
  { name: 'Basement Demo (unreleased)', artist: { '#text': 'The Nobles Jazz Band' }, album: { '#text': '' }, date: { uts: String(Math.floor((now - 40 * 60e3) / 1000)) } },
  { name: 'Espresso', artist: { '#text': 'Sabrina Carpenter' }, album: { '#text': "Short n' Sweet" }, date: { uts: String(Math.floor((now - 70 * 60e3) / 1000)) } },
]

// Last.fm's public music facts (artist.getsimilar / gettoptracks / gettoptags), keyed by lower-case artist.
export const LF_SIMILAR = {
  'frank sinatra': [['Dean Martin', 0.92], ['Bing Crosby', 0.71], ['Lofi Girl', 0.4], ['Clairo', 0.05]],
  'soothing spore': [['Sleepy Fish', 0.95]],
  'laufey': [['Clairo', 0.6], ['Frank Sinatra', 0.3]],
}
export const LF_TOP = {
  'frank sinatra': ['Fly Me to the Moon', 'My Way', "'S Wonderful"],
  'dean martin': ["That's Amore", 'Everybody Loves Somebody'],
  'bing crosby': ['Swinging on a Star', 'Pennies from Heaven'],
  'clairo': ['Juna', 'Sofia', 'Bags'],
  'laufey': ['From The Start', 'Valentine'],
  'lofi girl': ['Snowman'],
  'soothing spore': ['Deep Rest'],
  'sleepy fish': ['Drift'],
}
export const LF_TAGS = {
  'frank sinatra': [['jazz', 100], ['crooner', 70], ['oldies', 50]],
  'dean martin': [['seen live', 100], ['oldies', 90], ['swing', 70], ['crooner', 60]],
  'bing crosby': [['christmas', 100], ['swing', 60]],
  'clairo': [['bedroom pop', 100], ['indie', 80]],
  'soothing spore': [['sleep', 100], ['ambient', 90]],
  'sleepy fish': [['lo-fi', 100]],
  'lofi girl': [['lofi', 100], ['chillhop', 80]],
  'laufey': [['female vocalists', 100], ['jazz', 90]],
}

export function fakeFetch(calls = []) {
  return async (url, init = {}) => {
    const u = new URL(url)
    const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
    if (u.host === 'accounts.spotify.com' && u.pathname === '/api/token') {
      calls.push('spotify:token')
      const ok = init.headers?.Authorization === 'Basic ' + btoa(`${FAKE.spotifyId}:${FAKE.spotifySecret}`)
      if (ok) return json({ access_token: 'APP', expires_in: 3600 })
      // Spotify's real replies: a known Client ID with the wrong secret, or an unknown Client ID.
      const knownId = (init.headers?.Authorization ?? '').startsWith('Basic ' + btoa(`${FAKE.spotifyId}:`).slice(0, 8))
      return json({ error: 'invalid_client', error_description: knownId ? 'Invalid client secret' : 'Invalid client' }, 400)
    }
    if (u.host === 'api.spotify.com') {
      if (init.headers?.Authorization !== 'Bearer APP') return json({ error: 'no token' }, 401)
      const path = u.pathname.replace('/v1', '')
      calls.push('spotify:' + path)
      if (path === '/search') {
        // Spotify's Development Mode rule (Feb 2026): at most 10 results per search.
        if (Number(u.searchParams.get('limit') ?? 5) > 10) return json({ error: { status: 400, message: 'Invalid limit' } }, 400)
        const q = u.searchParams.get('q').toLowerCase().replace(/track:|artist:/g, ' ')
        const words = q.split(/\s+/).filter(Boolean)
        const items = SP_TRACKS.filter((t) => words.every((w) => `${t.name} ${t.artists[0].name}`.toLowerCase().includes(w)))
        return json({ tracks: { items } })
      }
      if (path.startsWith('/tracks/')) { const t = SP_TRACKS.find((x) => x.id === path.split('/')[2]); return t ? json(t) : json({ error: 'not found' }, 404) }
      if (path === '/artists') return json({ artists: u.searchParams.get('ids').split(',').map((id) => ({ id, genres: SP_GENRES[id] ?? [] })) })
      return json({ error: 'unknown' }, 404)
    }
    if (u.host === 'ws.audioscrobbler.com') {
      const p = Object.fromEntries(u.searchParams)
      calls.push('lastfm:' + p.method)
      if (p.api_key !== FAKE.lastfmKey) return json({ error: 10, message: 'Invalid API key' }, 403)
      if (p.method === 'auth.getSession') {
        const { api_sig, format, ...rest } = p
        const want = md5(Object.keys(rest).sort().map((k) => k + rest[k]).join('') + FAKE.lastfmSecret)
        if (api_sig !== want) return json({ error: 13, message: 'Invalid method signature supplied' }, 403)
        if (p.token !== FAKE.lastfmToken) return json({ error: 4, message: 'Unauthorized Token' }, 403)
        return json({ session: { name: FAKE.lastfmUser, key: 'SK', subscriber: 0 } })
      }
      const lfArtist = (p.artist ?? '').toLowerCase()
      const unknownArtist = () => json({ error: 6, message: 'The artist you supplied could not be found' })
      if (p.method === 'artist.getsimilar') {
        if (!LF_SIMILAR[lfArtist]) return unknownArtist()
        return json({ similarartists: { artist: LF_SIMILAR[lfArtist].slice(0, Number(p.limit) || 100).map(([name, match]) => ({ name, match: String(match) })) } })
      }
      if (p.method === 'artist.gettoptracks') {
        if (!LF_TOP[lfArtist]) return unknownArtist()
        const name = Object.keys(LF_TAGS).concat(Object.keys(LF_TOP)).find((k) => k === lfArtist)
        return json({ toptracks: { track: LF_TOP[lfArtist].slice(0, Number(p.limit) || 50).map((t) => ({ name: t, artist: { name: p.artist } })), '@attr': { artist: name } } })
      }
      if (p.method === 'artist.gettoptags') {
        if (!LF_TAGS[lfArtist]) return json({ toptags: { tag: [] } })
        return json({ toptags: { tag: LF_TAGS[lfArtist].map(([name, count]) => ({ name, count })) } })
      }
      if (p.method === 'user.getrecenttracks') {
        const from = Number(p.from ?? 0) * 1000
        const all = SCROBBLES(Date.now()).filter((s) => !s.date || Number(s.date.uts) * 1000 >= from)
        return json({ recenttracks: { track: all, '@attr': { totalPages: '1', user: p.user } } })
      }
    }
    return json({ error: 'unexpected request ' + url }, 500)
  }
}

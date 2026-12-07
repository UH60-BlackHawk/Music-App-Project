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

// Deezer and MusicBrainz stand-ins (public data, no keys), built from the same artists.
const DZ_IDS = {}
const dzId = (name) => (DZ_IDS[name.toLowerCase()] ??= 1000 + Object.keys(DZ_IDS).length)
const dzName = (id) => Object.entries(DZ_IDS).find(([, v]) => v === id)?.[0]
const proper = (lower) => [...Object.keys(LF_TOP), ...Object.keys(LF_SIMILAR)].includes(lower) ? lower.replace(/\b\w/g, (c) => c.toUpperCase()) : lower
// Deezer files albums under broad genres; MusicBrainz has community tags. Sleep music: no MusicBrainz entry,
// Deezer says "Electro", but its album titles give it away.
export const DZ_GENRES = { 'frank sinatra': ['Jazz'], 'dean martin': ['Jazz'], 'bing crosby': ['Jazz'], 'clairo': ['Alternative', 'Pop'], 'laufey': ['Jazz'], 'soothing spore': ['Electro'], 'sleepy fish': ['Electro'], 'lofi girl': ['Rap/Hip Hop'] }
export const DZ_ALBUMS = { 'soothing spore': ['Deep Sleep Music for Babies', 'Rest'], 'sleepy fish': ['My Room Becomes the Sea'] }
export const MB_TAGS = { 'frank sinatra': [['jazz', 12], ['vocal jazz', 9], ['traditional pop', 7]], 'dean martin': [['vocal jazz', 4], ['traditional pop', 3]], 'sleepy fish': [['lo-fi', 3], ['chillhop', 2]], 'clairo': [['bedroom pop', 6], ['indie pop', 4]] }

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
    if (u.host === 'api.deezer.com') {
      const path = u.pathname
      calls.push('deezer:' + path.replace(/\d+/g, ':id'))
      const known = (n) => LF_TOP[n] || LF_SIMILAR[n] || DZ_GENRES[n]
      if (path === '/search/artist') {
        const q = u.searchParams.get('q').toLowerCase()
        return json({ data: known(q) ? [{ id: dzId(q), name: proper(q) }] : [] })
      }
      const m = path.match(/^\/(artist|album)\/(\d+)(?:\/(\w+))?$/)
      if (m?.[1] === 'album') return json({ genres: { data: (DZ_GENRES[dzName(Math.floor(Number(m[2]) / 10))] ?? []).map((g) => ({ name: g })) } })
      const name = m && dzName(Number(m[2]))
      if (!m || !name) return json({ error: { type: 'DataException', message: 'no data', code: 800 } })
      const limit = Number(u.searchParams.get('limit') ?? 25)
      if (m[3] === 'related') return json({ data: (LF_SIMILAR[name] ?? []).slice(0, limit).map(([n]) => ({ id: dzId(n), name: n })) })
      if (m[3] === 'top') return json({ data: (LF_TOP[name] ?? []).slice(0, limit).map((t, i) => ({ id: i + 1, title: t, duration: 180 + i, artist: { id: m[2], name: proper(name) }, album: { title: t } })) })
      if (m[3] === 'albums') return json({ data: (DZ_ALBUMS[name] ?? [name + ' album']).map((t, i) => ({ id: Number(m[2]) * 10 + i, title: t })) })
    }
    if (u.host === 'musicbrainz.org') {
      calls.push('musicbrainz')
      if (!/Aux/.test(init.headers?.['User-Agent'] ?? '')) return json({ error: 'missing user agent' }, 403)
      const name = (u.searchParams.get('query').match(/artist:"(.*)"/) ?? [])[1]?.toLowerCase() ?? ''
      const tags = MB_TAGS[name]
      return json({ artists: tags ? [{ name: proper(name), score: 100, tags: tags.map(([t, c]) => ({ name: t, count: c })) }] : [] })
    }
    return json({ error: 'unexpected request ' + url }, 500)
  }
}

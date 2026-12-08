// What the server functions actually do. Runtime-agnostic: the Supabase wrappers (../spotify/index.ts,
// ../lastfm/index.ts) and the local test bridge both call these with their own database and fetch.
import { cleanTitle, emptyBundle, shortHash, type CatalogBundle, type CatalogTrack } from './music.ts'
import { spotifyIdFromLink, type Spotify, type SpTrack } from './spotify.ts'
import type { Lastfm } from './lastfm.ts'
import { HOLIDAY_WORDS, type MusicFacts } from './facts.ts'

/** The database operations the functions need. Runs with server rights (security rules bypassed), so each use is deliberate. */
export interface Db {
  trackBySpotifyId(spotifyId: string): Promise<CatalogTrack | null>
  /** Catalog songs by this artist (any case); the caller matches titles. */
  tracksByArtistName(artist: string): Promise<(CatalogTrack & { artistName: string })[]>
  artistIdByName(name: string): Promise<string | null>
  trackInfo(trackId: string): Promise<{ title: string; artist: string; spotifyId: string | null } | null>
  setTrackSpotifyId(trackId: string, spotifyId: string): Promise<void>
  insertCatalog(b: CatalogBundle): Promise<void>
  lastfmProfile(uid: string): Promise<{ username: string | null; syncedAt: number | null }>
  /** Link a Last.fm account to a student. Throws if it's already linked to someone else. */
  linkLastfm(uid: string, username: string): Promise<void>
  finishLastfmSync(uid: string, syncedAt: number | null, nowPlaying: string | null): Promise<void>
  insertListens(uid: string, plays: { trackId: string; at: number }[]): Promise<number>
  /** Every song this student has played (newest first, capped), with its artist. */
  listenHistory(uid: string): Promise<{ title: string; artist: string; artistId: string; genre: string; at: number }[]>
  /** When suggestions last ran, and the genres this student keeps out of For You (background listening). */
  suggestProfile(uid: string): Promise<{ suggestedAt: number | null; quietGenres: string[] }>
  /** Replace this student's suggestions and stamp the time. */
  saveSuggestions(uid: string, rows: { trackId: string; seed: string; score: number }[], at: number): Promise<void>
  /**
   * Artists whose genre hasn't been looked up yet, with one of their song titles (to tell apart artists who
   * share a name): `first` ids before any others, or only those with `onlyFirst`.
   */
  artistsNeedingGenre(first: string[], limit: number, onlyFirst?: boolean): Promise<{ id: string; name: string; title?: string }[]>
  /** Genre of each named artist already in the catalog (lower-case name -> genre). */
  genresByArtistName(names: string[]): Promise<Record<string, string>>
  /** Record a looked-up genre (null: nothing useful found; only mark it as checked). Leaves admin-locked genres alone. */
  setArtistGenre(id: string, genre: string | null): Promise<void>
}

export class UserError extends Error {}

export interface SongResult { id: string; title: string; artist: string; album: string; dur: number; spotifyId: string; isNew: boolean }

/** Find each Spotify track in the catalog (by Spotify id, then by title + artist) or describe new catalog rows for it. */
async function toCatalog(db: Db, spotify: Spotify, items: SpTrack[]) {
  const bundle = emptyBundle()
  const results: SongResult[] = []
  const needGenres = new Set<string>()
  const pending: { t: SpTrack; result: SongResult }[] = []
  for (const t of items) {
    const main = t.artists[0] ?? { id: 'unknown', name: 'Unknown artist' }
    let found = await db.trackBySpotifyId(t.id)
    if (!found) {
      const want = cleanTitle(t.name)
      found = (await db.tracksByArtistName(main.name)).find((x) => cleanTitle(x.title) === want) ?? null
      if (found && !found.spotifyId) await db.setTrackSpotifyId(found.id, t.id)
    }
    const result: SongResult = { id: found?.id ?? 't-sp-' + t.id, title: t.name, artist: main.name, album: t.album.name, dur: Math.round(t.duration_ms / 1000), spotifyId: t.id, isNew: !found }
    results.push(result)
    if (!found) { pending.push({ t, result }); if (!(await db.artistIdByName(main.name))) needGenres.add(main.id) }
  }
  const genres = needGenres.size ? await spotify.genres([...needGenres]) : {}
  for (const { t, result } of pending) {
    const main = t.artists[0] ?? { id: 'unknown', name: 'Unknown artist' }
    const artistId = (await db.artistIdByName(main.name)) ?? 'ar-sp-' + main.id
    if (artistId.startsWith('ar-sp-') && !bundle.artists.some((a) => a.id === artistId)) bundle.artists.push({ id: artistId, name: main.name, genre: genres[main.id] ?? 'pop', spotifyId: main.id })
    const albumId = 'al-sp-' + t.album.id
    if (!bundle.albums.some((a) => a.id === albumId)) bundle.albums.push({ id: albumId, title: t.album.name, artistId, year: Number((t.album.release_date ?? '').slice(0, 4)) || 0, spotifyId: t.album.id })
    if (!bundle.tracks.some((x) => x.id === result.id)) bundle.tracks.push({ id: result.id, title: t.name, artistId, albumId, dur: result.dur, spotifyId: t.id })
  }
  return { results, catalog: bundle }
}

/** POST /functions/v1/spotify — search all of Spotify, look up a pasted link, or find a catalog song's Spotify id. */
export async function spotifyAction(body: Record<string, unknown>, ctx: { db: Db; spotify: Spotify }) {
  const { db, spotify } = ctx
  switch (body.action) {
    case 'search': {
      const q = String(body.q ?? '').trim().slice(0, 100)
      if (q.length < 2) return { results: [], catalog: emptyBundle() }
      const linked = spotifyIdFromLink(q)
      if (linked) { const t = await spotify.track(linked); return toCatalog(db, spotify, t ? [t] : []) }
      return toCatalog(db, spotify, await spotify.search(q, 10))
    }
    case 'track': {
      const id = spotifyIdFromLink(String(body.link ?? '')) ?? String(body.spotifyId ?? '')
      const t = await spotify.track(id)
      if (!t) throw new UserError('That link isn’t a Spotify song we could find.')
      return toCatalog(db, spotify, [t])
    }
    case 'resolve': {
      const info = await db.trackInfo(String(body.trackId ?? ''))
      if (!info) throw new UserError('Unknown song')
      if (info.spotifyId) return { spotifyId: info.spotifyId }
      const items = await spotify.search(`track:${info.title} artist:${info.artist}`, 5)
      const want = cleanTitle(info.title)
      const best = items.find((t) => cleanTitle(t.name) === want && t.artists.some((a) => a.name.toLowerCase() === info.artist.toLowerCase())) ?? items[0]
      if (!best) return { spotifyId: null }
      await db.setTrackSpotifyId(String(body.trackId), best.id)
      return { spotifyId: best.id }
    }
    default: throw new UserError('Unknown action')
  }
}

const SYNC_WINDOW_MS = 14 * 864e5
const MAX_SPOTIFY_LOOKUPS = 40

/** POST /functions/v1/lastfm — link a Last.fm account (after Last.fm sign-in) and import recent plays. */
export async function lastfmAction(body: Record<string, unknown>, ctx: { uid: string; db: Db; lastfm: Lastfm; spotify: Spotify | null }) {
  const { uid, db, lastfm } = ctx
  if (body.action === 'connect') {
    const token = String(body.token ?? '')
    if (!/^[A-Za-z0-9]{20,64}$/.test(token)) throw new UserError('That Last.fm sign-in has expired. Try connecting again.')
    const username = await lastfm.usernameFromToken(token)
    await db.linkLastfm(uid, username)
    return { username, ...(await syncLastfm(ctx)) }
  }
  if (body.action === 'sync') return syncLastfm(ctx)
  throw new UserError('Unknown action')
}

async function syncLastfm(ctx: { uid: string; db: Db; lastfm: Lastfm; spotify: Spotify | null }) {
  const { uid, db, lastfm, spotify } = ctx
  const prof = await db.lastfmProfile(uid)
  if (!prof.username) throw new UserError('Connect Last.fm first.')
  const from = Math.floor((prof.syncedAt ?? Date.now() - SYNC_WINDOW_MS) / 1000)
  const scrobbles = await lastfm.recent(prof.username, from)

  // Match each distinct song once: catalog first, then Spotify search, else a Last.fm-only catalog entry.
  const ids = new Map<string, string>()
  const bundle = emptyBundle()
  let lookups = 0
  for (const s of scrobbles) {
    const key = cleanTitle(s.title) + '|' + s.artist.toLowerCase()
    if (ids.has(key) || !s.title || !s.artist) continue
    const known = (await db.tracksByArtistName(s.artist)).find((x) => cleanTitle(x.title) === cleanTitle(s.title))
    if (known) { ids.set(key, known.id); continue }
    if (spotify && lookups < MAX_SPOTIFY_LOOKUPS) {
      lookups++
      const items = await spotify.search(`track:${s.title} artist:${s.artist}`, 3).catch(() => [])
      const match = items.find((t) => cleanTitle(t.name) === cleanTitle(s.title)) ?? null
      if (match) {
        const { results, catalog } = await toCatalog(db, spotify, [match])
        ids.set(key, results[0].id)
        for (const k of ['artists', 'albums', 'tracks'] as const) for (const x of catalog[k]) if (!(bundle[k] as { id: string }[]).some((y) => y.id === x.id)) (bundle[k] as unknown[]).push(x)
        continue
      }
    }
    const artistId = (await db.artistIdByName(s.artist)) ?? 'ar-lf-' + shortHash(s.artist.toLowerCase())
    if (artistId.startsWith('ar-lf-') && !bundle.artists.some((a) => a.id === artistId)) bundle.artists.push({ id: artistId, name: s.artist, genre: 'pop' })
    const albumId = 'al-lf-' + shortHash((s.album || s.title) + '|' + s.artist.toLowerCase())
    if (!bundle.albums.some((a) => a.id === albumId)) bundle.albums.push({ id: albumId, title: s.album || s.title, artistId, year: 0 })
    const trackId = 't-lf-' + shortHash(key)
    if (!bundle.tracks.some((t) => t.id === trackId)) bundle.tracks.push({ id: trackId, title: s.title, artistId, albumId, dur: 180 })
    ids.set(key, trackId)
  }
  await db.insertCatalog(bundle)
  const idFor = (s: { title: string; artist: string }) => ids.get(cleanTitle(s.title) + '|' + s.artist.toLowerCase())
  const plays = scrobbles.filter((s) => s.playedAt && idFor(s)).map((s) => ({ trackId: idFor(s)!, at: s.playedAt! }))
  const imported = await db.insertListens(uid, plays)
  const now = scrobbles.find((s) => s.nowPlaying)
  const latest = plays.reduce((m, p) => Math.max(m, p.at), prof.syncedAt ?? 0)
  await db.finishLastfmSync(uid, latest || null, now ? idFor(now) ?? null : null)
  return { imported, seen: scrobbles.length }
}

// ---------------------------------------------------------------------------------------------------------
// For You candidates (POST /functions/v1/music). Spotify gives Development Mode apps no recommendations or
// genres, and Last.fm now charges for API keys, so the server uses free public data (facts.ts: Deezer for
// similar artists and their songs, MusicBrainz then Deezer for genres). It finds artists similar to the ones
// this student plays and their best-known songs the student hasn't heard. These are only candidates: the
// app's own algorithm (src/lib/recs.ts) ranks them and gives each pick its reason. The same run looks up
// genres for artists Aux doesn't have one for yet.
// ---------------------------------------------------------------------------------------------------------
const SUGGEST_EVERY_MS = 6 * 3600e3
const HALF_LIFE_MS = 30 * 864e5
const SEEDS = 6, SIMILAR_PER_SEED = 10, CANDIDATE_ARTISTS = 15, SONGS_PER_ARTIST = 2, MORE_FROM_SEEDS = 3
/**
 * Genre lookups per run: the student's own artists (until all are done; runs continue on every app start until
 * then), and others'. MusicBrainz allows about one request a second (two per artist), so it's used for the
 * student's most-played ones only.
 */
const MY_GENRE_LOOKUPS = 40, OTHER_GENRE_LOOKUPS = 10, PRECISE_LOOKUPS = 15

/** Run `fn` over `items`, a few at a time. */
async function inBatches<T, R>(items: T[], size: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = []
  for (let i = 0; i < items.length; i += size) out.push(...await Promise.all(items.slice(i, i + size).map(fn)))
  return out
}

/** Look up genres for artists Aux has no checked genre for yet (`first` ids first). Returns how many got one. */
async function tagGenres(db: Db, facts: MusicFacts, first: string[], limit: number, onlyFirst = false) {
  const todo = await db.artistsNeedingGenre(first, limit, onlyFirst)
  const tagged = await inBatches(todo, 4, async (a) => {
    const genre = await facts.genre(a.name, { title: a.title, precise: todo.indexOf(a) < PRECISE_LOOKUPS }).catch(() => null)
    await db.setArtistGenre(a.id, genre)
    return genre ? 1 : 0
  })
  return tagged.reduce((x: number, y) => x + y, 0)
}

/** POST /functions/v1/music: refresh this student's For You candidates. */
export async function musicAction(body: Record<string, unknown>, ctx: { uid: string; db: Db; facts: MusicFacts }) {
  if (body.action === 'suggest') return suggest(ctx, body.force === true)
  throw new UserError('Unknown action')
}

async function suggest(ctx: { uid: string; db: Db; facts: MusicFacts }, force: boolean) {
  const { uid, db, facts } = ctx
  const prof = await db.suggestProfile(uid)
  let history = await db.listenHistory(uid)
  // Most-played artists first, so the ones that shape taste get the precise lookup.
  const plays = new Map<string, number>()
  for (const h of history) plays.set(h.artistId, (plays.get(h.artistId) ?? 0) + 1)
  const mine = [...plays.keys()].sort((a, b) => plays.get(b)! - plays.get(a)!)
  // Runs every few hours, or sooner while some of this student's artists still have no genre.
  const unfinished = (await db.artistsNeedingGenre(mine, 1, true)).length > 0
  if (!force && !unfinished && prof.suggestedAt && Date.now() - prof.suggestedAt < SUGGEST_EVERY_MS) return { skipped: true }
  const quiet = new Set(prof.quietGenres)

  // Genres first: this student's own artists, so background listening (quiet genres) can be told apart.
  let tagged = await tagGenres(db, facts, mine, MY_GENRE_LOOKUPS, true)
  if (tagged) history = await db.listenHistory(uid)
  // Everything played counts as heard; only non-background plays shape taste.
  const heard = new Set(history.map((h) => cleanTitle(h.title) + '|' + h.artist.toLowerCase()))
  const taste = history.filter((h) => !quiet.has(h.genre))
  // Taste: each play counts less as it gets older (half weight after 30 days).
  const weight = new Map<string, { w: number; artistId: string }>()
  for (const h of taste) {
    const k = h.artist.toLowerCase()
    const e = weight.get(k) ?? { w: 0, artistId: h.artistId }
    e.w += Math.pow(0.5, (Date.now() - h.at) / HALF_LIFE_MS)
    weight.set(k, e)
  }
  const names = new Map(taste.map((h) => [h.artist.toLowerCase(), h.artist]))
  const background = new Set(history.filter((h) => quiet.has(h.genre)).map((h) => h.artist.toLowerCase()))
  const seeds = [...weight.entries()].sort((a, b) => b[1].w - a[1].w).slice(0, SEEDS)
  const top = seeds[0]?.[1].w ?? 1

  // Similar artists, scored by how much this student plays the seed times how similar the artist is.
  const cand = new Map<string, { name: string; score: number; seed: string }>()
  const similar = await inBatches(seeds, 3, async ([k]) => ({ k, list: await facts.similarArtists(names.get(k)!, SIMILAR_PER_SEED).catch(() => []) }))
  for (const { k, list } of similar) {
    const seedW = weight.get(k)!.w / top
    for (const a of list) {
      const key = a.name.toLowerCase()
      if (weight.has(key) || background.has(key)) continue // one of theirs ("More from" below), or background music
      const score = seedW * a.match
      const prev = cand.get(key)
      if (!prev || prev.score < score) cand.set(key, { name: a.name, score, seed: names.get(k)! })
    }
  }
  const picks = [...cand.values()].sort((a, b) => b.score - a.score).slice(0, CANDIDATE_ARTISTS)
  // Plus unheard songs by their own favourite artists ("More from …"), a little below the best similar ones.
  const more = seeds.slice(0, MORE_FROM_SEEDS).map(([k]) => ({ name: names.get(k)!, score: 0.6 * weight.get(k)!.w / top, seed: names.get(k)! }))

  // Each candidate artist's genre (catalog first, else the quick lookup). Quiet genres are dropped.
  const knownGenre = await db.genresByArtistName(picks.map((a) => a.name))
  // Deezer and MusicBrainz file many older singers under the catch-all "pop". When that's all that's known
  // about a similar artist, they take the genre of the student's artist they're similar to (Doris Day, similar
  // to Frank Sinatra, is Traditional Pop like him). `inherited` records those so they're saved on the artist.
  const seedGenre = new Map(taste.map((h) => [h.artist.toLowerCase(), h.genre]))
  const inherited = new Map<string, string>() // artist name (lower) -> genre
  const songs: { title: string; artist: string; score: number; seed: string; genre: string | null }[] = []
  await inBatches([...picks, ...more], 4, async (a) => {
    // (candidate genres use MusicBrainz too: Deezer files crooners like Dean Martin under Pop)
    let genre = knownGenre[a.name.toLowerCase()] ?? (picks.includes(a) ? await facts.genre(a.name, { precise: true }).catch(() => null) : null)
    const fromSeed = seedGenre.get(a.seed.toLowerCase())
    if (picks.includes(a) && (!genre || genre === 'pop') && fromSeed && fromSeed !== 'pop' && !quiet.has(fromSeed)) {
      genre = fromSeed
      inherited.set(a.name.toLowerCase(), fromSeed)
    }
    if (genre && quiet.has(genre)) return
    const tops = await facts.topTracks(a.name, 6).catch(() => [])
    // Deezer's top songs follow the season; prefer each artist's non-holiday songs (For You also caps holiday picks).
    const fresh = tops.filter((t) => !heard.has(cleanTitle(t.title) + '|' + t.artist.toLowerCase()))
    ;[...fresh.filter((t) => !HOLIDAY_WORDS.test(t.title)), ...fresh.filter((t) => HOLIDAY_WORDS.test(t.title))].slice(0, SONGS_PER_ARTIST)
      .forEach((t, i) => songs.push({ title: t.title, artist: t.artist, score: a.score * (i ? 0.85 : 1), seed: a.seed, genre }))
  })

  // Find each song in Aux's catalog, or add it (the player finds it on Spotify when played).
  const bundle = emptyBundle()
  const newArtists = new Map<string, string>() // name (lower) -> new artist id
  const rows: { trackId: string; seed: string; score: number }[] = []
  for (const s of songs) {
    const known = (await db.tracksByArtistName(s.artist)).find((x) => cleanTitle(x.title) === cleanTitle(s.title))
    let trackId = known?.id
    if (!trackId) {
      let artistId = (await db.artistIdByName(s.artist)) ?? newArtists.get(s.artist.toLowerCase())
      if (!artistId) {
        artistId = 'ar-lf-' + shortHash(s.artist.toLowerCase())
        newArtists.set(s.artist.toLowerCase(), artistId)
        bundle.artists.push({ id: artistId, name: s.artist, genre: s.genre ?? 'pop' })
      }
      const albumId = 'al-lf-' + shortHash(s.title + '|' + s.artist.toLowerCase())
      if (!bundle.albums.some((a) => a.id === albumId)) bundle.albums.push({ id: albumId, title: s.title, artistId, year: 0 })
      trackId = 't-lf-' + shortHash(cleanTitle(s.title) + '|' + s.artist.toLowerCase())
      if (!bundle.tracks.some((t) => t.id === trackId)) bundle.tracks.push({ id: trackId, title: s.title, artistId, albumId, dur: 180 })
    }
    if (!rows.some((r) => r.trackId === trackId)) rows.push({ trackId, seed: s.seed, score: Math.round(Math.min(1, s.score) * 1000) / 1000 })
  }
  await db.insertCatalog(bundle)
  await db.saveSuggestions(uid, rows, Date.now())
  for (const [name, g] of inherited) {
    const id = await db.artistIdByName(name)
    if (id) await db.setArtistGenre(id, g) // marks it checked; never touches an admin-locked genre
  }

  // Then genres for the new artists (other than those just given their similar artist's genre), and anyone else's still waiting.
  tagged += await tagGenres(db, facts, [...newArtists.entries()].filter(([n]) => !inherited.has(n)).map(([, id]) => id), OTHER_GENRE_LOOKUPS)
  return { suggested: rows.length, tagged }
}

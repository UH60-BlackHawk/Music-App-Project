import type { Data, ID, Track } from '../types'
import { artists, genreLabel, genreMatches, QUIET_DEFAULT, songKey, trackList, tracks, type GenreFilter } from '../data/catalog'
import { DAY } from '../data/seed'
import { canSee, visibleFriends } from './select'

export interface Suggestion { track: Track; score: number; reason: string }

const first = (name: string) => name.split(' ')[0]
/** A play counts half as much after this long, so For You follows what you're into now. */
const HALF_LIFE = 30 * DAY
/** At most this many picks by one artist, so the list doesn't turn into one artist's discography. */
const PER_ARTIST = 2
/** At most this many holiday songs (the owner's choice: Deezer's December top songs are mostly Christmas songs). */
const MAX_HOLIDAY = 2
/** Christmas and other holiday song titles. Same list as HOLIDAY_WORDS in supabase/functions/_shared/facts.ts. */
const HOLIDAY_WORDS = /christmas|xmas|holiday|santa|sleigh|jingle|let it snow|snowfall|snowman|winter wonderland|mistletoe|noel|navidad|reindeer|silent night|deck the|frosty|rudolph|auld lang syne|chestnut|mem'?ries|silver bells|marshmallow world|gingerbread|\bcarol|holly|nutcracker|cold outside|o holy night|hark the|joy to the world|drummer boy|wonderful time of the year|rockin' around|\bmerry\b|yule|new year/i

/**
 * "For You": songs you haven't heard, ranked by Aux's own algorithm. Never uses Spotify's recommendations.
 *
 * 1. Skip anything you already know: songs you've played, rated, sent, or have in your Spotify top tracks
 *    (any version of the same song, so a remaster doesn't sneak back in).
 * 2. Build your taste: artists and genres you play, recent plays counting more, plus the genres you picked.
 * 3. Score every other song in Aux on several signals:
 *    - similar artists (live mode: candidates the server found on Last.fm, weighted by how much you play the artist
 *      they're similar to),
 *    - classmates with similar taste (cosine similarity of artist plays) who play it,
 *    - friends playing or rating it highly, or sending it to you,
 *    - more by artists you play, your genres, and what's popular at Nobles lately.
 * 4. Mix artists (at most two picks each, at most two holiday songs) and give each pick its strongest reason.
 * Background listening (the student's "quiet" genres, Lo-fi & Chill by default) counts as heard but doesn't
 * shape taste, and isn't suggested unless the student filters to that genre.
 * Only activity you're allowed to see (canSee) is used.
 */
export function forYou(s: Data, n = 12, genre: GenreFilter = 'all'): Suggestion[] {
  const now = Date.now()
  const me = s.users.me
  const liked = me.genres ?? []
  const quiet = new Set(me.quietGenres ?? QUIET_DEFAULT)
  const friends = visibleFriends(s)
  const decay = (at: number) => Math.pow(0.5, Math.max(0, now - at) / HALF_LIFE)

  // 1. What you already know.
  const knownIds = new Set<ID>()
  const mine = s.listens.filter((l) => l.userId === 'me' && tracks[l.trackId])
  for (const l of mine) knownIds.add(l.trackId)
  for (const r of s.ratings) if (r.userId === 'me' && r.itemType === 'track') knownIds.add(r.itemId)
  for (const r of s.recs) if (r.fromId === 'me') knownIds.add(r.trackId)
  for (const id of me.spotifySync?.topTracks ?? []) knownIds.add(id)
  const knownKeys = new Set([...knownIds].filter((id) => tracks[id]).map((id) => songKey(tracks[id])))
  const known = (t: Track) => knownIds.has(t.id) || knownKeys.has(songKey(t))

  // 2. Your taste.
  const artistW: Record<ID, number> = {}
  const genreW: Record<string, number> = {}
  const add = (artistId: ID, w: number) => {
    if (!artists[artistId] || quiet.has(artists[artistId].genre)) return
    artistW[artistId] = (artistW[artistId] ?? 0) + w
    genreW[artists[artistId].genre] = (genreW[artists[artistId].genre] ?? 0) + w
  }
  for (const l of mine) add(tracks[l.trackId].artistId, decay(l.at))
  for (const id of me.spotifySync?.topArtists ?? []) add(id, 1)
  for (const r of s.ratings) if (r.userId === 'me' && r.itemType === 'track' && r.stars >= 4 && tracks[r.itemId]) add(tracks[r.itemId].artistId, 1)
  const maxA = Math.max(0, ...Object.values(artistW)) || 1
  const maxG0 = Math.max(0, ...Object.values(genreW))
  for (const g of liked) genreW[g] = (genreW[g] ?? 0) + (maxG0 * 0.5 || 1)
  const maxG = Math.max(0, ...Object.values(genreW)) || 1
  const topGenre = Object.entries(genreW).sort((a, b) => b[1] - a[1])[0]?.[0]

  // 3a. Classmates with similar taste: cosine similarity between your artist weights and theirs.
  const theirs: Record<ID, Record<ID, number>> = {}
  const seen = new Set<string>()
  const recent: Record<ID, Set<ID>> = {} // track -> visible classmates who played it in the last 30 days
  for (const l of s.listens) {
    if (l.userId === 'me' || !tracks[l.trackId] || !canSee(s, 'me', l.userId)) continue
    const a = tracks[l.trackId].artistId
    if (quiet.has(artists[a]?.genre)) continue
    ;(theirs[l.userId] ??= {})[a] = (theirs[l.userId][a] ?? 0) + 1
    if (now - l.at < 30 * DAY) (recent[l.trackId] ??= new Set()).add(l.userId)
  }
  const myNorm = Math.sqrt(Object.values(artistW).reduce((x, v) => x + v * v, 0)) || 1
  const sim: Record<ID, number> = {}
  for (const [u, vec] of Object.entries(theirs)) {
    let dot = 0, sq = 0
    for (const [a, v] of Object.entries(vec)) { dot += v * (artistW[a] ?? 0); sq += v * v }
    if (dot > 0) sim[u] = dot / (myNorm * Math.sqrt(sq))
  }
  // A song's score: the share of "similar-taste weight" (similarity squared, so close matches count far more)
  // among classmates who play it. 1 = everyone like you plays it; songs that are merely popular score low.
  const simMass = Object.values(sim).reduce((x, v) => x + v * v, 0) || 1
  const cf: Record<ID, { score: number; who: ID[] }> = {}
  for (const l of s.listens) {
    const w = sim[l.userId]
    if (!w || seen.has(l.userId + l.trackId)) continue
    seen.add(l.userId + l.trackId)
    const e = (cf[l.trackId] ??= { score: 0, who: [] })
    e.score += (w * w) / simMass
    if (w >= 0.5) e.who.push(l.userId) // only clearly similar classmates are named in the reason
  }

  // 3b. Other signals.
  const similar = new Map((s.suggestions ?? []).map((x) => [x.trackId, x]))
  const weekPlayers: Record<ID, Set<ID>> = {}
  for (const l of s.listens) if (now - l.at < 7 * DAY && friends.includes(l.userId)) (weekPlayers[l.trackId] ??= new Set()).add(l.userId)

  const scored: Suggestion[] = []
  for (const t of trackList) {
    if (known(t) || !artists[t.artistId]) continue
    const g = artists[t.artistId].genre
    if (!genreMatches(genre, g, liked)) continue
    if (quiet.has(g) && genre !== g) continue // background music only when asked for by name
    const artistName = artists[t.artistId].name
    const lf = similar.get(t.id)
    const c = cf[t.id]
    const players = [...(weekPlayers[t.id] ?? [])]
    const high = s.ratings.filter((r) => friends.includes(r.userId) && r.stars >= 4 && !r.hidden && (r.itemId === t.id || r.itemId === t.albumId))
    const sent = s.recs.filter((r) => r.toId === 'me' && r.trackId === t.id && !s.blocks.includes(r.fromId))
    const artistAff = (artistW[t.artistId] ?? 0) / maxA
    const genreAff = (genreW[g] ?? 0) / maxG
    const popular = Math.min(1, (recent[t.id]?.size ?? 0) / 5)
    const lfMore = lf && lf.seed.toLowerCase() === artistName.toLowerCase()
    // Social signals count fully for songs that fit your taste, and less for ones that don't.
    const fit = 0.35 + 0.65 * Math.max(genreAff, artistAff, liked.includes(g) ? 0.8 : 0)

    const parts: [number, string][] = [
      [lf ? 5 * lf.score : 0, lf && lf.score >= 0.2 ? (lfMore ? `More from ${artistName}` : `Similar to ${lf.seed}`) : ''],
      [c ? 6 * c.score : 0, c?.who.length ? (c.who.length > 1 ? `Played by ${c.who.length} classmates with taste like yours` : `${first(s.users[c.who[0]].name)} has taste like yours and plays this`) : ''],
      [Math.min(players.length, 3) * 1.4 * fit, players.length > 1 ? `${players.length} friends played this this week` : players.length ? `${first(s.users[players[0]].name)} played this this week` : ''],
      [Math.min(high.length, 2) * 1.6 * fit, high.length ? `${first(s.users[high[0].userId].name)} rated ${high[0].itemType === 'album' ? 'the album' : 'this'} ★ ${high[0].stars}` : ''],
      [sent.length ? 1.5 : 0, sent.length ? `${first(s.users[sent[0].fromId].name)} sent you this` : ''],
      [lfMore ? 0 : artistAff * 2.5, artistAff > 0 ? `More from ${artistName}` : ''],
      [genreAff * 1.5, genreAff > 0 ? (g === topGenre ? `Big in ${genreLabel(g)}, your top genre` : `Because you listen to ${genreLabel(g)}`) : ''],
      [liked.includes(g) ? 1.5 : 0, liked.includes(g) ? `Because you like ${genreLabel(g)}` : ''],
      [popular * fit, popular > 0 ? 'Popular at Nobles this month' : ''],
    ]
    const score = parts.reduce((a, p) => a + p[0], 0)
    const best = parts.filter((p) => p[1] && p[0] > 0).sort((a, b) => b[0] - a[0])[0]
    if (score > 0.6 && best) scored.push({ track: t, score, reason: best[1] })
  }

  // 4. Mix: best first, at most PER_ARTIST per artist and MAX_HOLIDAY holiday songs; if that leaves too few,
  // top up with other artists' repeats, but never more holiday songs.
  scored.sort((a, b) => b.score - a.score)
  const out: Suggestion[] = []
  const perArtist: Record<ID, number> = {}
  let holiday = 0
  const holidayOk = (x: Suggestion) => !HOLIDAY_WORDS.test(x.track.title) || holiday < MAX_HOLIDAY
  const take = (x: Suggestion) => { out.push(x); if (HOLIDAY_WORDS.test(x.track.title)) holiday++ }
  for (const x of scored) {
    if (out.length >= n) break
    if ((perArtist[x.track.artistId] ?? 0) >= PER_ARTIST || !holidayOk(x)) continue
    perArtist[x.track.artistId] = (perArtist[x.track.artistId] ?? 0) + 1
    take(x)
  }
  for (const x of scored) if (out.length < n && !out.includes(x) && holidayOk(x)) take(x)
  return out
}

/** "Your Friends Are Into": what the people I follow (and can see) played most this week. */
export function friendsInto(s: Data, n = 8, genre: GenreFilter = 'all') {
  const liked = s.users.me.genres ?? []
  const now = Date.now()
  const friends = visibleFriends(s)
  const who: Record<ID, Set<ID>> = {}
  const plays: Record<ID, number> = {}
  const artistWho: Record<ID, Set<ID>> = {}
  for (const l of s.listens) {
    if (now - l.at >= 7 * DAY || !friends.includes(l.userId)) continue
    if (!genreMatches(genre, artists[tracks[l.trackId].artistId].genre, liked)) continue
    ;(who[l.trackId] ??= new Set()).add(l.userId)
    plays[l.trackId] = (plays[l.trackId] ?? 0) + 1
    ;(artistWho[tracks[l.trackId].artistId] ??= new Set()).add(l.userId)
  }
  const songs = Object.keys(who)
    .map((id) => ({ track: tracks[id], friends: who[id].size, plays: plays[id] }))
    .sort((a, b) => b.friends - a.friends || b.plays - a.plays)
    .slice(0, n)
    .map((x) => ({ ...x, reason: `${x.friends} friend${x.friends === 1 ? '' : 's'} · ${x.plays} plays this week` }))
  const arts = Object.keys(artistWho)
    .map((id) => ({ artist: artists[id], friends: artistWho[id].size }))
    .sort((a, b) => b.friends - a.friends)
    .slice(0, 6)
  return { songs, artists: arts }
}

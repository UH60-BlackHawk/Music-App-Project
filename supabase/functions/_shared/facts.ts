// Public music facts for For You: similar artists, their best-known songs, and an artist's genre.
// Similar artists and songs come from Deezer. Genres come from MusicBrainz's community tags when it knows
// the artist (they distinguish lo-fi, ambient and vocal jazz), otherwise from Deezer's album genres, with
// a check of names and album titles for sleep / study / lo-fi music, which Deezer files under Electro or Pop.
import type { Deezer, DzArtist } from './deezer.ts'
import type { MusicBrainz } from './musicbrainz.ts'
import { mapTags } from './music.ts'

/** Deezer's genre names that the shared tag rules wouldn't place well. null = not a genre Aux has. */
const DEEZER_GENRES: Record<string, string | null> = {
  'dance': 'electronic', 'electro': 'electronic', 'rap/hip hop': 'hip-hop', 'soul & funk': 'soul', 'latin music': 'latin',
  'brazilian music': 'latin', 'k-pop': 'k-pop', 'films/games': null, 'kids': null, 'christian': null, 'french chanson': null,
  'african music': null, 'arabic music': null, 'asian music': null, 'indian music': null,
}
/** Words in an artist's name, album titles or song titles that mark background listening (sleep, study, lo-fi). */
export const BACKGROUND_WORDS = /\b(sleep|sleeping|lo-?fi|study|studying|relax|relaxing|calm|meditation|ambient|white noise|rain sounds|chillhop|lullab|slowed|reverb)/i
/**
 * Deezer files small ambient / sleep / bedroom-electronic producers under "Electro". Real dance and electronic
 * acts have far more Deezer fans, so an "Electro" artist with fewer than this is treated as background music.
 */
export const SMALL_ELECTRO_FANS = 30000

export function deezerGenre(names: string[]): string | null {
  for (const n of names) {
    const k = n.toLowerCase()
    if (k in DEEZER_GENRES) { if (DEEZER_GENRES[k]) return DEEZER_GENRES[k]; continue }
    const g = mapTags([{ name: n }])
    if (g) return g
  }
  return null
}

export function createMusicFacts(opts: { deezer: Deezer; musicbrainz: MusicBrainz }) {
  const { deezer, musicbrainz } = opts
  const ids = new Map<string, DzArtist | null>()
  const find = async (name: string, title?: string) => {
    const k = name.toLowerCase()
    if (!ids.has(k)) ids.set(k, await (title ? deezer.findArtistBySong(name, title).then((a) => a ?? deezer.findArtist(name)) : deezer.findArtist(name)).catch(() => null))
    return ids.get(k)!
  }
  return {
    /** Artists similar to this one, most similar first, with a 0..1 match (Deezer gives an order, not a score). */
    async similarArtists(name: string, limit = 10): Promise<{ name: string; match: number }[]> {
      const a = await find(name)
      if (!a) return []
      const list = await deezer.related(a.id, limit).catch(() => [])
      for (const r of list) if (!ids.has(r.name.toLowerCase())) ids.set(r.name.toLowerCase(), r)
      return list.map((r, i) => ({ name: r.name, match: Math.round((1 - (0.7 * i) / Math.max(1, list.length)) * 100) / 100 }))
    },
    /** An artist's best-known songs, most popular first. */
    async topTracks(name: string, limit = 6): Promise<{ title: string; artist: string }[]> {
      const a = await find(name)
      return a ? (await deezer.top(a.id, limit).catch(() => [])).map((t) => ({ title: t.title, artist: t.artist || a.name })) : []
    },
    /**
     * Aux genre for an artist, or null if no source says anything useful. `title` (a song by them) pins down
     * which artist is meant when several share the name. `precise` also asks MusicBrainz (slow: ~2 s each).
     */
    async genre(name: string, o: { title?: string; precise?: boolean } = {}): Promise<string | null> {
      if (BACKGROUND_WORDS.test(name) || (o.title && BACKGROUND_WORDS.test(o.title))) return 'chill'
      const a = await find(name, o.title)
      const dz = a ? await deezer.albumGenres(a.id).catch(() => ({ genres: [] as string[], titles: [] as string[] })) : null
      if (dz?.titles.some((t) => BACKGROUND_WORDS.test(t))) return 'chill'
      const dzGenre = dz ? deezerGenre(dz.genres) : null
      const smallElectro = dzGenre === 'electronic' && a?.fans !== undefined && a.fans < SMALL_ELECTRO_FANS
      if (o.precise) {
        const g = mapTags(await musicbrainz.artistTags(name, o.title).catch(() => []), 1)
        // MusicBrainz's tags are the most precise, except that it can't tell a tiny bedroom producer from a
        // well-known act of the same name as reliably as Deezer's fan count does.
        if (g && !(smallElectro && g !== 'chill')) return g
      }
      return smallElectro ? 'chill' : dzGenre
    },
  }
}
export type MusicFacts = ReturnType<typeof createMusicFacts>

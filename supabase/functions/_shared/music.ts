// Song-matching helpers shared by the server functions.
// mapGenre and cleanTitle mirror the same-named logic in src/data/catalog.ts; keep them in step.

/** Lower-case, drop "(feat. …)", "[…]" and "- 2004 Remaster" style suffixes, collapse punctuation. */
export const cleanTitle = (s: string) =>
  s.toLowerCase().replace(/\(.*?\)|\[.*?\]|- .*remaster.*$/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

const GENRE_RULES: [RegExp, string][] = [
  // Checked in this order for each tag, so more specific genres come first ("alternative r&b" is R&B,
  // "indie folk" is Folk, "post-punk" is Alternative, "symphonic metal" is Metal). Era tags like "oldies" or "60s" match nothing.
  [/hyperpop|digicore|glitchcore/, 'hyperpop'],
  [/lo-?fi|chillhop|chill|ambient|sleep|study|relax|meditation|downtempo|new age/, 'chill'],
  [/k-?pop|korean/, 'k-pop'],
  [/latin|reggaeton|salsa|bachata|cumbia|regional mexican|corridos|bossa nova|mpb/, 'latin'],
  [/reggae|dancehall|\bska\b|\bdub\b/, 'reggae'],
  [/hip hop|hip-hop|\brap\b|trap|drill|grime|boom bap/, 'hip-hop'],
  [/r&b|rnb|neo soul/, 'r&b'],
  [/\bsoul\b|funk|motown|disco|doo-wop|gospel/, 'soul'],
  [/blues/, 'blues'],
  [/jazz|swing|big band|bebop|crooner|vocal standards|easy listening|lounge/, 'jazz'],
  [/metal|deathcore/, 'metal'],
  [/classical|orchestra|opera|baroque|symphon|composer/, 'classical'],
  [/country|bluegrass|honky/, 'country'],
  [/folk|americana|singer-songwriter|acoustic/, 'folk'],
  [/post-punk|new wave|grunge|alternative|alt-rock/, 'alternative'],
  [/\bemo\b|punk|post-hardcore|screamo|hardcore/, 'emo'],
  [/electronic|electronica|\bedm\b|\bhouse\b|techno|trance|dubstep|drum and bass|trip-hop|\bidm\b/, 'electronic'],
  [/indie|bedroom|shoegaze|dream pop|chamber/, 'indie'],
  [/rock|garage|psych/, 'rock'],
  [/pop|dance|synth/, 'pop'],
]
/** Map Spotify's free-text artist genres onto Aux's genres. Unknown → pop. */
export function mapGenre(genres: string[] = []): string {
  for (const g of genres) for (const [re, id] of GENRE_RULES) if (re.test(g.toLowerCase())) return id
  return 'pop'
}

/**
 * Aux genre from an artist's tags (Last.fm's or MusicBrainz's, most-used first), or null if none of them say anything about
 * genre (tags like "seen live", "female vocalists" or "60s" are skipped). Only tags used at least `minCount` times
 * count (Last.fm counts run 0..100; MusicBrainz counts are raw votes, so it passes 1).
 */
export function mapTags(tags: { name: string; count?: number }[] = [], minCount = 5): string | null {
  for (const t of tags.slice(0, 8)) {
    if (t.count !== undefined && t.count < minCount) continue
    const g = t.name.toLowerCase()
    for (const [re, id] of GENRE_RULES) if (re.test(g)) return id
  }
  return null
}

/** A short stable id fragment from text (for songs that exist only on Last.fm). */
export function shortHash(s: string): string {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}

export interface CatalogArtist { id: string; name: string; genre: string; spotifyId?: string }
export interface CatalogAlbum { id: string; title: string; artistId: string; year: number; spotifyId?: string }
export interface CatalogTrack { id: string; title: string; artistId: string; albumId: string; dur: number; spotifyId?: string }
export interface CatalogBundle { artists: CatalogArtist[]; albums: CatalogAlbum[]; tracks: CatalogTrack[] }
export const emptyBundle = (): CatalogBundle => ({ artists: [], albums: [], tracks: [] })

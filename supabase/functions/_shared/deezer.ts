// Deezer's public API (no account or key): artists, related artists, top songs, and album genres.
// Used for For You's similar-artist candidates and as a second source of genres (after MusicBrainz).
// Read-only public data; nothing about students is sent. Limit: 50 requests per 5 seconds, so calls are
// spaced out (`spacingMs`).
// deno-lint-ignore-file no-explicit-any
type Fetch = typeof fetch

/** A Deezer artist. `fans` is Deezer's follower count (small for bedroom / sleep-music producers). */
export interface DzArtist { id: number; name: string; fans?: number }

export function createDeezer(opts: { fetch?: Fetch; apiBase?: string; spacingMs?: number } = {}) {
  const f = opts.fetch ?? fetch
  const base = opts.apiBase ?? 'https://api.deezer.com'
  const spacing = opts.spacingMs ?? 120
  let next = 0
  async function get(path: string): Promise<any> {
    // Simple rate limit: start calls at least `spacing` ms apart.
    const wait = Math.max(0, next - Date.now())
    next = Math.max(Date.now(), next) + spacing
    if (wait) await new Promise((r) => setTimeout(r, wait))
    const res = await f(base + path)
    const j = await res.json().catch(() => null)
    // Deezer reports errors inside a 200 reply, e.g. { error: { type: 'DataException', code: 800 } } for "not found".
    if (!res.ok || j?.error) {
      if (j?.error?.code === 800) return null
      throw new Error(`Deezer ${res.status}: ${j?.error?.message ?? 'request failed'}`)
    }
    return j
  }
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const artist = (a: any): DzArtist => ({ id: a.id, name: a.name, fans: a.nb_fan ?? undefined })
  return {
    /** The Deezer artist with exactly this name (ignoring case and punctuation), or null. Ambiguous for common names. */
    async findArtist(name: string): Promise<DzArtist | null> {
      const j = await get(`/search/artist?q=${encodeURIComponent(name)}&limit=5`)
      const hit = (j?.data ?? []).find((a: any) => norm(a.name) === norm(name))
      return hit ? artist(hit) : null
    },
    /** The artist who recorded this song: tells apart artists who share a name. */
    async findArtistBySong(name: string, title: string): Promise<DzArtist | null> {
      // The match must be this song (same start of title) by an artist of this name: an artist name alone can
      // belong to someone else ("nightfall" the sleep producer vs Nightfall the metal band).
      const want = norm(title.replace(/\s*[([].*$/, ''))
      const by = (j: any) => (j?.data ?? []).find((t: any) => norm(t.artist?.name ?? '') === norm(name) && norm(String(t.title ?? '')).startsWith(want))
      // Exact fields first, then a looser free-text search (titles differ slightly between services).
      let hit = by(await get(`/search?q=${encodeURIComponent(`artist:"${name}" track:"${title}"`)}&limit=5`))
      if (!hit) hit = by(await get(`/search?q=${encodeURIComponent(`${name} ${title.replace(/\s*[([].*$/, '')}`)}&limit=10`))
      if (!hit) return null
      const a = await get(`/artist/${hit.artist.id}`)
      return a ? artist(a) : { id: hit.artist.id, name: hit.artist.name }
    },
    /** Artists Deezer lists as related, most related first. */
    async related(id: number, limit = 10): Promise<DzArtist[]> {
      const j = await get(`/artist/${id}/related?limit=${limit}`)
      return (j?.data ?? []).map(artist).filter((a: DzArtist) => a.name)
    },
    /** The artist's most popular songs. */
    async top(id: number, limit = 6): Promise<{ title: string; artist: string; album: string; dur: number }[]> {
      const j = await get(`/artist/${id}/top?limit=${limit}`)
      return (j?.data ?? []).map((t: any) => ({ title: String(t.title_short ?? t.title ?? ''), artist: String(t.artist?.name ?? ''), album: String(t.album?.title ?? ''), dur: Number(t.duration) || 180 }))
        .filter((t: { title: string }) => t.title)
    },
    /** Genre names Deezer files the artist's main albums under (e.g. "Jazz", "Rap/Hip Hop"), their album titles, and top song titles. */
    async albumGenres(id: number): Promise<{ genres: string[]; titles: string[] }> {
      const j = await get(`/artist/${id}/albums?limit=5`)
      const albums = (j?.data ?? []) as any[]
      // Count genres over up to three albums: an artist's first album is often a compilation or a holiday record.
      const counts = new Map<string, number>()
      for (const al of albums.slice(0, 3)) {
        const d = await get(`/album/${al.id}`)
        for (const g of d?.genres?.data ?? []) counts.set(String(g.name), (counts.get(String(g.name)) ?? 0) + 1)
      }
      return { genres: [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g), titles: albums.map((a) => String(a.title ?? '')) }
    },
  }
}
export type Deezer = ReturnType<typeof createDeezer>

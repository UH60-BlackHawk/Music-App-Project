// Deezer's public API (no account or key): artists, related artists, top songs, and album genres.
// Used for For You's similar-artist candidates and as a second source of genres (after MusicBrainz).
// Read-only public data; nothing about students is sent. Limit: about 50 requests per 5 seconds.
// deno-lint-ignore-file no-explicit-any
type Fetch = typeof fetch

export interface DzArtist { id: number; name: string }

export function createDeezer(opts: { fetch?: Fetch; apiBase?: string } = {}) {
  const f = opts.fetch ?? fetch
  const base = opts.apiBase ?? 'https://api.deezer.com'
  async function get(path: string): Promise<any> {
    const res = await f(base + path)
    const j = await res.json().catch(() => null)
    // Deezer reports errors inside a 200 reply, e.g. { error: { type: 'DataException', code: 800 } } for "not found".
    if (!res.ok || j?.error) {
      if (j?.error?.code === 800) return null
      throw new Error(`Deezer ${res.status}: ${j?.error?.message ?? 'request failed'}`)
    }
    return j
  }
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  return {
    /** The Deezer artist with exactly this name (ignoring case and punctuation), or null. */
    async findArtist(name: string): Promise<DzArtist | null> {
      const j = await get(`/search/artist?q=${encodeURIComponent(name)}&limit=5`)
      const hit = (j?.data ?? []).find((a: any) => norm(a.name) === norm(name))
      return hit ? { id: hit.id, name: hit.name } : null
    },
    /** Artists Deezer lists as related, most related first. */
    async related(id: number, limit = 10): Promise<DzArtist[]> {
      const j = await get(`/artist/${id}/related?limit=${limit}`)
      return (j?.data ?? []).map((a: any) => ({ id: a.id, name: a.name })).filter((a: DzArtist) => a.name)
    },
    /** The artist's most popular songs. */
    async top(id: number, limit = 6): Promise<{ title: string; artist: string; album: string; dur: number }[]> {
      const j = await get(`/artist/${id}/top?limit=${limit}`)
      return (j?.data ?? []).map((t: any) => ({ title: String(t.title_short ?? t.title ?? ''), artist: String(t.artist?.name ?? ''), album: String(t.album?.title ?? ''), dur: Number(t.duration) || 180 }))
        .filter((t: { title: string }) => t.title)
    },
    /** Genre names Deezer files the artist's main albums under (e.g. "Jazz", "Rap/Hip Hop"), plus their album titles. */
    async albumGenres(id: number): Promise<{ genres: string[]; titles: string[] }> {
      const j = await get(`/artist/${id}/albums?limit=3`)
      const albums = (j?.data ?? []) as any[]
      const first = albums[0] ? await get(`/album/${albums[0].id}`) : null
      return { genres: (first?.genres?.data ?? []).map((g: any) => String(g.name)), titles: albums.map((a) => String(a.title ?? '')) }
    },
  }
}
export type Deezer = ReturnType<typeof createDeezer>

// MusicBrainz (the open music encyclopedia; no account or key): community genre tags for artists, which
// include "lo-fi", "ambient" and "vocal jazz", unlike Deezer's broad genres. Its rules: a descriptive
// User-Agent, and about one request per second, so the caller spaces requests out.
// deno-lint-ignore-file no-explicit-any
type Fetch = typeof fetch

export function createMusicBrainz(opts: { fetch?: Fetch; apiBase?: string; userAgent?: string } = {}) {
  const f = opts.fetch ?? fetch
  const base = opts.apiBase ?? 'https://musicbrainz.org/ws/2'
  const ua = opts.userAgent ?? 'AuxStudentMusicApp/1.0 (school music app prototype)'
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  return {
    /** The artist's genre tags, most-voted first, or [] if MusicBrainz doesn't know them. */
    async artistTags(name: string): Promise<{ name: string; count: number }[]> {
      const res = await f(`${base}/artist?query=${encodeURIComponent(`artist:"${name}"`)}&limit=3&fmt=json`, { headers: { 'User-Agent': ua, Accept: 'application/json' } })
      if (res.status === 503) throw new Error('MusicBrainz is rate limiting')
      const j = await res.json().catch(() => null)
      const hit = (j?.artists ?? []).find((a: any) => norm(a.name) === norm(name) && (a.score ?? 0) >= 90)
      return ((hit?.tags ?? []) as any[]).map((t) => ({ name: String(t.name), count: Number(t.count) || 0 }))
        .filter((t) => t.count > 0).sort((a, b) => b.count - a.count)
    },
  }
}
export type MusicBrainz = ReturnType<typeof createMusicBrainz>

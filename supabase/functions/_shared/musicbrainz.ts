// MusicBrainz (the open music encyclopedia; no account or key): community genre tags for artists, which
// include "lo-fi", "ambient" and "vocal jazz", unlike Deezer's broad genres. Its rules: a descriptive
// User-Agent, and about one request per second, so every call here is spaced out (`spacingMs`).
// deno-lint-ignore-file no-explicit-any
type Fetch = typeof fetch

export function createMusicBrainz(opts: { fetch?: Fetch; apiBase?: string; userAgent?: string; spacingMs?: number } = {}) {
  const f = opts.fetch ?? fetch
  const base = opts.apiBase ?? 'https://musicbrainz.org/ws/2'
  const ua = opts.userAgent ?? 'AuxStudentMusicApp/1.0 (school music app prototype)'
  const spacing = opts.spacingMs ?? 1100
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  let queue: Promise<unknown> = Promise.resolve()
  /** One request at a time, `spacing` ms apart. */
  const get = (path: string): Promise<any> => {
    const run = queue.then(async () => {
      const res = await f(base + path, { headers: { 'User-Agent': ua, Accept: 'application/json' } })
      if (res.status === 503) throw new Error('MusicBrainz is rate limiting')
      return res.json().catch(() => null)
    })
    queue = run.catch(() => {}).then(() => new Promise((r) => setTimeout(r, spacing)))
    return run
  }
  const tagsOf = (a: any) => [...(a?.genres ?? []), ...(a?.tags ?? [])].map((t: any) => ({ name: String(t.name), count: Number(t.count) || 0 }))
    .filter((t) => t.count > 0).sort((x, y) => y.count - x.count)
  return {
    /**
     * The artist's genre tags, most-voted first, or [] if MusicBrainz doesn't know them. With a song title the
     * artist is found through that recording, so artists who share a name aren't mixed up.
     */
    async artistTags(name: string, title?: string): Promise<{ name: string; count: number }[]> {
      if (title) {
        const j = await get(`/recording?query=${encodeURIComponent(`recording:"${title}" AND artist:"${name}"`)}&limit=5&fmt=json`)
        const credit = (j?.recordings ?? []).flatMap((r: any) => r['artist-credit'] ?? []).map((c: any) => c.artist).find((a: any) => a && norm(a.name) === norm(name))
        if (!credit) return []
        return tagsOf(await get(`/artist/${credit.id}?inc=genres+tags&fmt=json`))
      }
      const j = await get(`/artist?query=${encodeURIComponent(`artist:"${name}"`)}&limit=3&fmt=json`)
      return tagsOf((j?.artists ?? []).find((a: any) => norm(a.name) === norm(name) && (a.score ?? 0) >= 90))
    },
  }
}
export type MusicBrainz = ReturnType<typeof createMusicBrainz>

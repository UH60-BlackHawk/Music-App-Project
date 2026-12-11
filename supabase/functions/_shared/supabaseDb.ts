// The Db operations (see db.ts) implemented with supabase-js and the service-role key.
// Only imported by the Deno entry points; the client is passed in so this file has no runtime imports.
import { UserError, type Db } from './db.ts'
import type { CatalogTrack } from './music.ts'

// deno-lint-ignore no-explicit-any
type Client = any
const like = (s: string) => s.replace(/[\\%_]/g, (c) => '\\' + c) // exact, case-insensitive match with ilike
// deno-lint-ignore no-explicit-any
const track = (r: any): CatalogTrack => ({ id: r.id, title: r.title, artistId: r.artist_id, albumId: r.album_id, dur: r.duration_s, spotifyId: r.spotify_id ?? undefined })
// deno-lint-ignore no-explicit-any
const must = ({ data, error }: { data: any; error: { message: string } | null }): any => { if (error) throw new Error(error.message); return data }

export function supabaseDb(sb: Client): Db {
  return {
    async trackBySpotifyId(id) {
      const r = must(await sb.from('tracks').select('*').eq('spotify_id', id).maybeSingle())
      return r ? track(r) : null
    },
    async tracksByArtistName(name) {
      const rows = must(await sb.from('tracks').select('*, artists!inner(name)').ilike('artists.name', like(name)).limit(200)) ?? []
      // deno-lint-ignore no-explicit-any
      return rows.map((r: any) => ({ ...track(r), artistName: r.artists.name }))
    },
    async artistIdByName(name) {
      const rows = must(await sb.from('artists').select('id').ilike('name', like(name)).limit(1)) ?? []
      return rows[0]?.id ?? null
    },
    async trackInfo(id) {
      const r = must(await sb.from('tracks').select('title, spotify_id, artists(name)').eq('id', id).maybeSingle())
      return r ? { title: r.title, artist: r.artists?.name ?? '', spotifyId: r.spotify_id } : null
    },
    async setTrackSpotifyId(id, spotifyId) {
      await sb.from('tracks').update({ spotify_id: spotifyId }).eq('id', id).is('spotify_id', null) // ignore clashes
    },
    async insertCatalog(b) {
      if (b.artists.length) must(await sb.from('artists').upsert(b.artists.map((a) => ({ id: a.id, name: a.name, genre: a.genre, spotify_id: a.spotifyId ?? null })), { ignoreDuplicates: true }))
      if (b.albums.length) must(await sb.from('albums').upsert(b.albums.map((a) => ({ id: a.id, title: a.title, artist_id: a.artistId, year: a.year || null, spotify_id: a.spotifyId ?? null })), { ignoreDuplicates: true }))
      if (b.tracks.length) must(await sb.from('tracks').upsert(b.tracks.map((t) => ({ id: t.id, title: t.title, artist_id: t.artistId, album_id: t.albumId, duration_s: t.dur, spotify_id: t.spotifyId ?? null })), { ignoreDuplicates: true }))
    },
    async lastfmProfile(uid) {
      const r = must(await sb.from('profiles').select('lastfm_username, lastfm_synced_at').eq('id', uid).single())
      return { username: r.lastfm_username, syncedAt: r.lastfm_synced_at ? Date.parse(r.lastfm_synced_at) : null }
    },
    async linkLastfm(uid, username) {
      const taken = must(await sb.from('profiles').select('id').ilike('lastfm_username', like(username)).neq('id', uid).limit(1)) ?? []
      if (taken.length) throw new UserError('That Last.fm account is already linked to another student.')
      must(await sb.from('profiles').update({ lastfm_username: username, lastfm_synced_at: null }).eq('id', uid))
    },
    async finishLastfmSync(uid, syncedAt, nowPlaying) {
      const patch: Record<string, unknown> = {}
      if (syncedAt) patch.lastfm_synced_at = new Date(syncedAt).toISOString()
      if (nowPlaying) patch.now_playing = nowPlaying
      if (Object.keys(patch).length) must(await sb.from('profiles').update(patch).eq('id', uid))
    },
    async listenHistory(uid) {
      const rows = must(await sb.from('listens').select('played_at, tracks!inner(title, artist_id, artists!inner(name, genre))')
        .eq('user_id', uid).order('played_at', { ascending: false }).limit(5000)) ?? []
      // deno-lint-ignore no-explicit-any
      return rows.map((r: any) => ({ title: r.tracks.title, artist: r.tracks.artists.name, artistId: r.tracks.artist_id, genre: r.tracks.artists.genre, at: Date.parse(r.played_at) }))
    },
    async suggestProfile(uid) {
      const r = must(await sb.from('profiles').select('suggested_at, quiet_genres').eq('id', uid).single())
      return { suggestedAt: r?.suggested_at ? Date.parse(r.suggested_at) : null, quietGenres: r?.quiet_genres ?? [] }
    },
    async genresByArtistName(names) {
      const out: Record<string, string> = {}
      // One case-insensitive lookup per name (at most 15 candidate artists per run).
      for (const n of names) {
        const rows = must(await sb.from('artists').select('name, genre').ilike('name', like(n)).limit(1)) ?? []
        if (rows[0]) out[n.toLowerCase()] = rows[0].genre
      }
      return out
    },
    async saveSuggestions(uid, rows, at) {
      must(await sb.from('suggestions').delete().eq('user_id', uid))
      if (rows.length) must(await sb.from('suggestions').upsert(rows.map((s) => ({ user_id: uid, track_id: s.trackId, seed: s.seed, score: s.score })), { ignoreDuplicates: true }))
      must(await sb.from('profiles').update({ suggested_at: new Date(at).toISOString() }).eq('id', uid))
    },
    async artistsNeedingGenre(first, limit, onlyFirst = false) {
      // deno-lint-ignore no-explicit-any
      const shape = (a: any) => ({ id: a.id, name: a.name, title: a.tracks?.[0]?.title ?? undefined })
      const ids = first.slice(0, 300)
      // deno-lint-ignore no-explicit-any
      const mine: any[] = ids.length ? must(await sb.from('artists').select('id, name, tracks(title)').is('genre_checked_at', null).eq('genre_locked', false).in('id', ids).limit(300)) ?? [] : []
      mine.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)) // keep the caller's order (most played first)
      if (onlyFirst || mine.length >= limit) return mine.slice(0, limit).map(shape)
      const rest = must(await sb.from('artists').select('id, name, tracks(title)').is('genre_checked_at', null).eq('genre_locked', false).limit(limit)) ?? []
      // deno-lint-ignore no-explicit-any
      return [...mine, ...rest.filter((a: any) => !mine.some((m) => m.id === a.id))].slice(0, limit).map(shape)
    },
    async setArtistGenre(id, genre) {
      // Never touch a genre an admin set by hand (genre_locked).
      must(await sb.from('artists').update(genre ? { genre, genre_checked_at: new Date().toISOString() } : { genre_checked_at: new Date().toISOString() }).eq('id', id).eq('genre_locked', false))
    },
    async insertListens(uid, plays) {
      if (!plays.length) return 0
      const rows = must(await sb.from('listens').upsert(
        plays.map((p) => ({ user_id: uid, track_id: p.trackId, played_at: new Date(p.at).toISOString() })),
        { onConflict: 'user_id,track_id,played_at', ignoreDuplicates: true },
      ).select('id')) ?? []
      return rows.length
    },
    async serverKey(name) {
      const r = must(await sb.from('server_keys').select('value').eq('name', name).maybeSingle())
      return r?.value ?? null
    },
    async saveServerKey(name, value) {
      must(await sb.from('server_keys').upsert({ name, value }, { onConflict: 'name', ignoreDuplicates: true }))
    },
    async savePushSubscription(uid, sub) {
      must(await sb.from('push_subscriptions').upsert({ endpoint: sub.endpoint, user_id: uid, p256dh: sub.p256dh, auth: sub.auth }, { onConflict: 'endpoint' }))
    },
    async deletePushSubscription(endpoint, uid) {
      let q = sb.from('push_subscriptions').delete().eq('endpoint', endpoint)
      if (uid) q = q.eq('user_id', uid)
      must(await q)
    },
    async pushSubscriptions(uid) {
      const rows = must(await sb.from('push_subscriptions').select('endpoint, p256dh, auth').eq('user_id', uid))
      return rows ?? []
    },
    async claimNewMessages(uid, ids) {
      const rows = must(await sb.from('songs_sent').update({ notified_at: new Date().toISOString() })
        .in('id', ids).eq('from_id', uid).not('to_id', 'is', null).is('notified_at', null)
        .gt('created_at', new Date(Date.now() - 10 * 60_000).toISOString())
        .select('id, to_id, track_id, note'))
      // deno-lint-ignore no-explicit-any
      return (rows ?? []).map((r: any) => ({ id: r.id, toId: r.to_id, trackId: r.track_id, note: r.note ?? '' }))
    },
    async displayName(uid) {
      const r = must(await sb.from('profiles').select('name, handle').eq('id', uid).maybeSingle())
      return r?.name || r?.handle || 'Someone'
    },
  }
}

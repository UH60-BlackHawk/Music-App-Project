// The server functions' Db (supabase/functions/_shared/handlers.ts) on a plain Postgres connection, for tests.
// Runs with server rights, like the Supabase service role.
import { UserError } from '../functions/_shared/handlers.ts'

const track = (r) => ({ id: r.id, title: r.title, artistId: r.artist_id, albumId: r.album_id, dur: r.duration_s, spotifyId: r.spotify_id ?? undefined })

export function pgDb(asUser) {
  const q = (sql, params = []) => asUser('service', (c) => c.query(sql, params))
  return {
    async trackBySpotifyId(id) { const r = await q('select * from tracks where spotify_id = $1', [id]); return r.rows[0] ? track(r.rows[0]) : null },
    async tracksByArtistName(name) {
      const r = await q('select t.*, a.name artist_name from tracks t join artists a on a.id = t.artist_id where lower(a.name) = lower($1)', [name])
      return r.rows.map((x) => ({ ...track(x), artistName: x.artist_name }))
    },
    async artistIdByName(name) { const r = await q('select id from artists where lower(name) = lower($1) limit 1', [name]); return r.rows[0]?.id ?? null },
    async trackInfo(id) {
      const r = await q('select t.title, t.spotify_id, a.name from tracks t join artists a on a.id = t.artist_id where t.id = $1', [id])
      return r.rows[0] ? { title: r.rows[0].title, artist: r.rows[0].name, spotifyId: r.rows[0].spotify_id } : null
    },
    async setTrackSpotifyId(id, sp) { await q('update tracks set spotify_id = $2 where id = $1 and spotify_id is null', [id, sp]).catch(() => {}) },
    async insertCatalog(b) {
      for (const a of b.artists) await q('insert into artists (id, name, genre, spotify_id) values ($1,$2,$3,$4) on conflict do nothing', [a.id, a.name, a.genre, a.spotifyId ?? null])
      for (const a of b.albums) await q('insert into albums (id, title, artist_id, year, spotify_id) values ($1,$2,$3,$4,$5) on conflict do nothing', [a.id, a.title, a.artistId, a.year || null, a.spotifyId ?? null])
      for (const t of b.tracks) await q('insert into tracks (id, title, artist_id, album_id, duration_s, spotify_id) values ($1,$2,$3,$4,$5,$6) on conflict do nothing', [t.id, t.title, t.artistId, t.albumId, t.dur, t.spotifyId ?? null])
    },
    async lastfmProfile(uid) {
      const r = await q('select lastfm_username, lastfm_synced_at from profiles where id = $1', [uid])
      return { username: r.rows[0]?.lastfm_username ?? null, syncedAt: r.rows[0]?.lastfm_synced_at ? r.rows[0].lastfm_synced_at.getTime() : null }
    },
    async linkLastfm(uid, username) {
      const taken = await q('select id from profiles where lower(lastfm_username) = lower($1) and id <> $2', [username, uid])
      if (taken.rowCount) throw new UserError('That Last.fm account is already linked to another student.')
      await q('update profiles set lastfm_username = $2, lastfm_synced_at = null where id = $1', [uid, username])
    },
    async finishLastfmSync(uid, at, now) {
      if (at) await q('update profiles set lastfm_synced_at = $2 where id = $1', [uid, new Date(at)])
      if (now) await q('update profiles set now_playing = $2 where id = $1', [uid, now])
    },
    async insertListens(uid, plays) {
      let n = 0
      for (const p of plays) n += (await q('insert into listens (user_id, track_id, played_at) values ($1,$2,$3) on conflict do nothing', [uid, p.trackId, new Date(p.at)])).rowCount
      return n
    },
    async listenHistory(uid) {
      const r = await q('select t.title, a.name, a.id artist_id, a.genre, l.played_at from listens l join tracks t on t.id = l.track_id join artists a on a.id = t.artist_id where l.user_id = $1 order by l.played_at desc limit 5000', [uid])
      return r.rows.map((x) => ({ title: x.title, artist: x.name, artistId: x.artist_id, genre: x.genre, at: x.played_at.getTime() }))
    },
    async suggestProfile(uid) {
      const r = await q('select suggested_at, quiet_genres from profiles where id = $1', [uid])
      return { suggestedAt: r.rows[0]?.suggested_at?.getTime() ?? null, quietGenres: r.rows[0]?.quiet_genres ?? [] }
    },
    async genresByArtistName(names) {
      const r = await q('select lower(name) n, genre from artists where lower(name) = any($1)', [names.map((x) => x.toLowerCase())])
      return Object.fromEntries(r.rows.map((x) => [x.n, x.genre]))
    },
    async saveSuggestions(uid, rows, at) {
      await q('delete from suggestions where user_id = $1', [uid])
      for (const s of rows) await q('insert into suggestions (user_id, track_id, seed, score) values ($1,$2,$3,$4) on conflict do nothing', [uid, s.trackId, s.seed, s.score])
      await q('update profiles set suggested_at = $2 where id = $1', [uid, new Date(at)])
    },
    async artistsNeedingGenre(first, limit, onlyFirst = false) {
      const r = await q(`select a.id, a.name, (select t.title from tracks t where t.artist_id = a.id order by t.title limit 1) title
        from artists a where a.genre_checked_at is null and not a.genre_locked ${onlyFirst ? 'and a.id = any($1)' : ''}
        order by array_position($1::text[], a.id) nulls last, a.id limit $2`, [first, limit])
      return r.rows.map((x) => ({ id: x.id, name: x.name, title: x.title ?? undefined }))
    },
    async setArtistGenre(id, genre) {
      await q('update artists set genre = coalesce($2, genre), genre_checked_at = now() where id = $1 and not genre_locked', [id, genre])
    },
    async serverKey(name) { const r = await q('select value from server_keys where name = $1', [name]); return r.rows[0]?.value ?? null },
    async saveServerKey(name, value) { await q('insert into server_keys (name, value) values ($1, $2) on conflict do nothing', [name, JSON.stringify(value)]) },
    async savePushSubscription(uid, s) {
      await q('insert into push_subscriptions (endpoint, user_id, p256dh, auth) values ($1,$2,$3,$4) on conflict (endpoint) do update set user_id = $2, p256dh = $3, auth = $4', [s.endpoint, uid, s.p256dh, s.auth])
    },
    async deletePushSubscription(endpoint, uid) {
      if (uid) await q('delete from push_subscriptions where endpoint = $1 and user_id = $2', [endpoint, uid])
      else await q('delete from push_subscriptions where endpoint = $1', [endpoint])
    },
    async pushSubscriptions(uid) { return (await q('select endpoint, p256dh, auth from push_subscriptions where user_id = $1', [uid])).rows },
    async claimNewMessages(uid, ids) {
      const r = await q(`update songs_sent set notified_at = now() where id::text = any($2) and from_id = $1 and to_id is not null
        and notified_at is null and created_at > now() - interval '10 minutes' returning id, to_id, track_id, note`, [uid, ids])
      return r.rows.map((x) => ({ id: x.id, toId: x.to_id, trackId: x.track_id, note: x.note ?? '' }))
    },
    async displayName(uid) { const r = await q('select name, handle from profiles where id = $1', [uid]); return r.rows[0]?.name || r.rows[0]?.handle || 'Someone' },
  }
}

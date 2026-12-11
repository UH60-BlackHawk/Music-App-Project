// Tests for the server functions (Spotify search / links / ids, Last.fm sign-in and import) against a local
// Postgres and stand-in Spotify and Last.fm services. Run: DATABASE_URL=… npm run test:functions
import { strict as assert } from 'node:assert'
import { asUser, resetDatabase } from './bridge.mjs'
import { pgDb } from './pgdb.mjs'
import { FAKE, FAKE_PUSH_HOSTS, PUSH_INBOX, fakeFetch } from './fakes.mjs'
import { mapTags } from '../functions/_shared/music.ts'
import { lastfmAction, musicAction, spotifyAction } from '../functions/_shared/handlers.ts'
import { createDeezer } from '../functions/_shared/deezer.ts'
import { createMusicBrainz } from '../functions/_shared/musicbrainz.ts'
import { createMusicFacts } from '../functions/_shared/facts.ts'
import { createSpotify, spotifyIdFromLink } from '../functions/_shared/spotify.ts'
import { createLastfm } from '../functions/_shared/lastfm.ts'
import { pushAction } from '../functions/_shared/push.ts'
import { b64url, fromB64url } from '../functions/_shared/webpush.ts'

await resetDatabase()
const calls = []
const db = pgDb(asUser)
const spotify = createSpotify({ clientId: FAKE.spotifyId, clientSecret: FAKE.spotifySecret, fetch: fakeFetch(calls) })
const lastfm = createLastfm({ apiKey: FAKE.lastfmKey, sharedSecret: FAKE.lastfmSecret, fetch: fakeFetch(calls) })
const newFacts = () => createMusicFacts({ deezer: createDeezer({ fetch: fakeFetch(calls), spacingMs: 0 }), musicbrainz: createMusicBrainz({ fetch: fakeFetch(calls), spacingMs: 0 }) })
const facts = newFacts()
const uid = await asUser('service', async (c) => (await c.query(`insert into auth.users (email) values ('mokafor27@nobles.edu') returning id`)).rows[0].id)
const other = await asUser('service', async (c) => (await c.query(`insert into auth.users (email) values ('lbrennan27@nobles.edu') returning id`)).rows[0].id)
const sql = (text, params) => asUser('service', (c) => c.query(text, params)).then((r) => r.rows)

let passed = 0
const results = []
async function test(name, fn) {
  try { await fn(); passed++; results.push('  ok   ' + name) } catch (e) { results.push('  FAIL ' + name + '\n       ' + (e.stack ?? e.message).split('\n').slice(0, 3).join('\n       ')) }
}

await test('pasted links of every common shape give the track id', () => {
  for (const link of ['https://open.spotify.com/track/4xqrdfXkTW4T0RauPLv3WA?si=abc123', 'open.spotify.com/intl-de/track/4xqrdfXkTW4T0RauPLv3WA', 'spotify:track:4xqrdfXkTW4T0RauPLv3WA'])
    assert.equal(spotifyIdFromLink(link), '4xqrdfXkTW4T0RauPLv3WA')
  assert.equal(spotifyIdFromLink('https://open.spotify.com/album/123'), null)
})
await test('search finds songs on Spotify and maps ones already in the catalog to their existing id', async () => {
  const r = await spotifyAction({ action: 'search', q: 'espresso' }, { db, spotify })
  assert.deepEqual(r.results.map((x) => [x.id, x.isNew]), [['t-espresso', false]])
  assert.equal((await sql(`select spotify_id from tracks where id = 't-espresso'`))[0].spotify_id, '6dOtVTDdiauQNBQEDOtlAB', 'existing song learns its Spotify id')
})
await test('new songs come back with catalog rows (artist genre mapped), but nothing is saved until used', async () => {
  const r = await spotifyAction({ action: 'search', q: 'from the start' }, { db, spotify })
  assert.deepEqual(r.results.map((x) => x.id), ['t-sp-4xqrdfXkTW4T0RauPLv3WA'])
  assert.deepEqual(r.catalog.artists, [{ id: 'ar-sp-spA3', name: 'Laufey', genre: 'indie', spotifyId: 'spA3' }])
  assert.equal(r.catalog.albums[0].year, 2023)
  assert.equal((await sql(`select count(*)::int n from tracks where id like 't-sp-%'`))[0].n, 0)
})
await test('new songs by artists already in the catalog reuse that artist', async () => {
  const r = await spotifyAction({ action: 'search', q: 'good luck babe' }, { db, spotify })
  assert.equal(r.catalog.tracks[0].artistId, 'ar-chappell-roan')
  assert.equal(r.catalog.artists.length, 0)
})
await test('a pasted link looks up that exact song', async () => {
  const r = await spotifyAction({ action: 'track', link: 'https://open.spotify.com/track/1BxfuPKGuaTgP7aM0Bbdwr?si=x' }, { db, spotify })
  assert.equal(r.results[0].title, 'Cruel Summer')
  await assert.rejects(spotifyAction({ action: 'track', link: 'https://open.spotify.com/track/doesnotexist00' }, { db, spotify }), /couldn|find/i)
})
await test('resolve finds and remembers the Spotify id of a catalog song', async () => {
  assert.deepEqual(await spotifyAction({ action: 'resolve', trackId: 't-juna' }, { db, spotify }), { spotifyId: '2plbrEY59IikOBgBGLjaoe' })
  calls.length = 0
  assert.deepEqual(await spotifyAction({ action: 'resolve', trackId: 't-juna' }, { db, spotify }), { spotifyId: '2plbrEY59IikOBgBGLjaoe' })
  assert.equal(calls.filter((c) => c.startsWith('spotify:/search')).length, 0, 'second time uses the saved id')
})
await test('the app-only Spotify token is fetched once and reused', async () => {
  assert.equal(calls.filter((c) => c === 'spotify:token').length, 0)
})
await test('Last.fm: a bad token is refused', async () => {
  await assert.rejects(lastfmAction({ action: 'connect', token: 'b'.repeat(32) }, { uid, db, lastfm, spotify }), /Unauthorized Token/)
})
await test('Last.fm: signing in links the account and imports recent plays', async () => {
  const r = await lastfmAction({ action: 'connect', token: FAKE.lastfmToken }, { uid, db, lastfm, spotify })
  assert.equal(r.username, 'maya_fm')
  assert.equal(r.imported, 4)
  const rows = await sql(`select l.track_id, t.title from listens l join tracks t on t.id = l.track_id where l.user_id = $1 order by l.played_at desc`, [uid])
  assert.deepEqual(rows.map((x) => x.track_id), ['t-juna', 't-sp-4xqrdfXkTW4T0RauPLv3WA', rows[2].track_id, 't-espresso'])
  assert.ok(rows[2].track_id.startsWith('t-lf-'), 'a song not on Spotify still gets a catalog entry')
  const p = (await sql('select lastfm_username, now_playing, lastfm_synced_at from profiles where id = $1', [uid]))[0]
  assert.equal(p.lastfm_username, 'maya_fm')
  assert.equal(p.now_playing, 't-sp-4xqrdfXkTW4T0RauPLv3WA', 'what is playing now is shown')
  assert.ok(p.lastfm_synced_at)
  const g = (await sql(`select a.genre from tracks t join artists a on a.id = t.artist_id where t.id = 't-sp-4xqrdfXkTW4T0RauPLv3WA'`))[0]
  assert.equal(g.genre, 'indie')
})
await test('Last.fm: syncing again adds no duplicates', async () => {
  const r = await lastfmAction({ action: 'sync' }, { uid, db, lastfm, spotify })
  assert.equal(r.imported, 0)
  assert.equal((await sql('select count(*)::int n from listens where user_id = $1', [uid]))[0].n, 4)
})
await test('Last.fm: one account cannot be linked to two students', async () => {
  await assert.rejects(lastfmAction({ action: 'connect', token: FAKE.lastfmToken }, { uid: other, db, lastfm, spotify }), /already linked/)
})
await test('Last.fm works without Spotify configured (plays still import)', async () => {
  await sql('update profiles set lastfm_username = null where id = $1', [uid])
  await sql('delete from listens')
  const r = await lastfmAction({ action: 'connect', token: FAKE.lastfmToken }, { uid, db, lastfm, spotify: null })
  assert.equal(r.imported, 4)
})
await test('Last.fm: sync before connecting gives a clear message', async () => {
  await assert.rejects(lastfmAction({ action: 'sync' }, { uid: other, db, lastfm, spotify }), /Connect Last.fm first/)
})

// ---------- For You candidates from Last.fm ----------
const listen = (who, trackId, minsAgo) => sql('insert into listens (user_id, track_id, played_at) values ($1,$2,$3)', [who, trackId, new Date(Date.now() - minsAgo * 60e3)])
await test('genre tags: real genres, most specific first; junk and era tags are skipped', () => {
  // Frank Sinatra's tags on Last.fm look like this:
  assert.equal(mapTags([{ name: 'jazz', count: 100 }, { name: 'swing', count: 60 }, { name: 'oldies', count: 50 }, { name: 'crooner', count: 40 }]), 'trad-pop', 'Sinatra\'s Last.fm tags: a crooner')
  assert.equal(mapTags([{ name: 'seen live', count: 100 }, { name: 'oldies', count: 90 }, { name: 'swing', count: 60 }]), 'jazz', 'era tags skipped, the first real genre wins')
  assert.equal(mapTags([{ name: 'classic rock', count: 100 }]), 'rock')
  assert.equal(mapTags([{ name: 'motown', count: 100 }]), 'soul')
  assert.equal(mapTags([{ name: 'alternative r&b', count: 100 }]), 'r&b')
  assert.equal(mapTags([{ name: 'indie folk', count: 100 }]), 'folk')
  assert.equal(mapTags([{ name: 'post-punk', count: 100 }]), 'alternative')
  assert.equal(mapTags([{ name: 'lo-fi hip hop', count: 100 }]), 'chill')
  assert.equal(mapTags([{ name: 'reggaeton', count: 100 }]), 'latin')
  assert.equal(mapTags([{ name: 'k-pop', count: 100 }]), 'k-pop')
  assert.equal(mapTags([{ name: 'house', count: 100 }]), 'electronic')
  assert.equal(mapTags([{ name: 'oldies', count: 100 }, { name: '60s', count: 80 }]), null)
  assert.equal(mapTags([{ name: 'sleep', count: 100 }]), 'chill')
  assert.equal(mapTags([{ name: 'female vocalists', count: 100 }, { name: '60s', count: 50 }]), null)
  assert.equal(mapTags([{ name: 'jazz', count: 2 }]), null, 'barely-used tags do not count')
})
await test('suggest: similar artists\' unheard songs, by how much the student plays the seed; heard songs never come back', async () => {
  // Liam plays Frank Sinatra (a lot) and a sleep-music artist, both imported from Spotify with no genre ("pop").
  await sql(`insert into artists (id, name, genre) values ('ar-sp-sin', 'Frank Sinatra', 'pop'), ('ar-sp-spore', 'Soothing Spore', 'pop')`)
  await sql(`insert into albums (id, title, artist_id) values ('al-sp-sin', 'Songs', 'ar-sp-sin'), ('al-sp-spore', 'Rest', 'ar-sp-spore')`)
  await sql(`insert into tracks (id, title, artist_id, album_id, duration_s) values ('t-sp-swon', '''S Wonderful', 'ar-sp-sin', 'al-sp-sin', 150), ('t-sp-fly', 'Fly Me To The Moon - Remastered', 'ar-sp-sin', 'al-sp-sin', 150), ('t-sp-rest', 'Rest', 'ar-sp-spore', 'al-sp-spore', 150)`)
  for (let i = 0; i < 6; i++) await listen(other, 't-sp-swon', 10 + i)
  await listen(other, 't-sp-fly', 30)
  await listen(other, 't-sp-rest', 40)
  const r = await musicAction({ action: 'suggest' }, { uid: other, db, facts })
  const rows = await sql(`select t.title, a.name, s.seed, s.score from suggestions s join tracks t on t.id = s.track_id join artists a on a.id = t.artist_id where s.user_id = $1 order by s.score desc`, [other])
  const titles = rows.map((x) => x.title)
  assert.ok(r.suggested >= 4, 'found suggestions: ' + JSON.stringify(rows))
  assert.equal(rows[0].name, 'Dean Martin', 'most similar artist to the most-played seed comes first')
  assert.ok(!titles.includes('Let It Snow! Let It Snow! Let It Snow!'), 'an artist\'s non-holiday songs are preferred: ' + titles)
  const peggy = (await sql(`select genre from artists where name = 'Peggy Lee'`))[0]
  assert.equal(peggy?.genre, 'trad-pop', 'a similar artist known only as "Pop" takes the genre of the artist they\'re similar to')
  assert.equal(rows[0].seed, 'Frank Sinatra')
  assert.ok(titles.includes('My Way'), '"More from" their own favourite artist, unheard songs only')
  assert.ok(!titles.includes("'S Wonderful") && !titles.includes('Fly Me to the Moon'), 'songs already heard are never suggested (even as a remaster)')
  assert.ok(rows.every((x) => x.score > 0 && x.score <= 1))
  const artistsSuggested = rows.map((x) => x.name)
  assert.ok(!artistsSuggested.some((n) => ['Sleepy Fish', 'Lofi Girl', 'Soothing Spore'].includes(n)), 'background (Lo-fi & Chill) music neither shapes picks nor gets suggested: ' + artistsSuggested)
  // Genres got looked up: Sinatra (jazz) -> Classics, the sleep artist -> Lo-fi & Chill, new artists too.
  const g = Object.fromEntries((await sql(`select name, genre from artists where name in ('Frank Sinatra', 'Soothing Spore', 'Dean Martin')`)).map((x) => [x.name, x.genre]))
  assert.deepEqual(g, { 'Frank Sinatra': 'trad-pop', 'Soothing Spore': 'chill', 'Dean Martin': 'trad-pop' })
})
await test('suggest: runs at most every few hours unless forced, and replaces the old list', async () => {
  assert.deepEqual(await musicAction({ action: 'suggest' }, { uid: other, db, facts }), { skipped: true })
  const before = (await sql('select count(*)::int n from suggestions where user_id = $1', [other]))[0].n
  await musicAction({ action: 'suggest', force: true }, { uid: other, db, facts })
  assert.equal((await sql('select count(*)::int n from suggestions where user_id = $1', [other]))[0].n, before)
})
await test('suggest: runs again straight away while some of the student\'s artists have no genre yet', async () => {
  await sql(`insert into artists (id, name, genre) values ('ar-sp-ofen', 'Ofenbach', 'pop')`)
  await sql(`insert into albums (id, title, artist_id) values ('al-sp-ofen', 'Head Shoulders', 'ar-sp-ofen')`)
  await sql(`insert into tracks (id, title, artist_id, album_id, duration_s) values ('t-sp-ofen', 'Be Mine', 'ar-sp-ofen', 'al-sp-ofen', 150)`)
  await listen(other, 't-sp-ofen', 5)
  const r = await musicAction({ action: 'suggest' }, { uid: other, db, facts })
  assert.ok(!r.skipped, 'not skipped although the last run was minutes ago')
  assert.equal((await sql(`select genre from artists where id = 'ar-sp-ofen'`))[0].genre, 'electronic')
  assert.deepEqual(await musicAction({ action: 'suggest' }, { uid: other, db, facts }), { skipped: true }, 'and once everything has a genre, it waits again')
})
await test('genres: an artist an admin locked is never looked up or changed', async () => {
  await sql(`update artists set genre = 'blues', genre_locked = true, genre_checked_at = null where id = 'ar-sp-sin'`)
  await musicAction({ action: 'suggest', force: true }, { uid: other, db, facts })
  assert.equal((await sql(`select genre from artists where id = 'ar-sp-sin'`))[0].genre, 'blues')
  await db.setArtistGenre('ar-sp-sin', 'jazz')
  assert.equal((await sql(`select genre from artists where id = 'ar-sp-sin'`))[0].genre, 'blues', 'even a direct lookup result leaves it alone')
  await sql(`update artists set genre = 'trad-pop', genre_locked = false where id = 'ar-sp-sin'`)
})
await test('suggest: a student who clears "keep out of my picks" gets lo-fi suggestions too', async () => {
  await sql(`update profiles set quiet_genres = '{}' where id = $1`, [other])
  await musicAction({ action: 'suggest', force: true }, { uid: other, db, facts })
  const names = (await sql(`select a.name from suggestions s join tracks t on t.id = s.track_id join artists a on a.id = t.artist_id where s.user_id = $1`, [other])).map((x) => x.name)
  assert.ok(names.includes('Sleepy Fish') && names.includes('Lofi Girl'), JSON.stringify(names))
  await sql(`update profiles set quiet_genres = '{chill}' where id = $1`, [other])
})
await test('genres: MusicBrainz tags first, then Deezer; sleep and ambient music is recognised', async () => {
  const f = newFacts()
  assert.equal(await f.genre('Frank Sinatra', { precise: true }), 'trad-pop', 'tagged jazz, vocal jazz, traditional pop: a crooner')
  assert.equal(await f.genre('Bing Crosby', { precise: true }), 'trad-pop', 'MusicBrainz: crooner / vocal jazz')
  assert.equal(await f.genre('Louis Armstrong', { precise: true }), 'jazz', 'a jazz musician stays Jazz')
  assert.equal(await f.genre('Louis Armstrong & His Hot Seven', { precise: true }), 'jazz', 'a band named after its leader takes the leader\'s genre')
  assert.equal(await newFacts().genre('Bing Crosby', { title: "Too-Ra-Loo-Ra-Loo-Ral (That's an Irish Lullaby)", precise: true }), 'trad-pop', 'a famous singer\'s lullaby isn\'t sleep music')
  assert.equal(await newFacts().genre('Bing Crosby'), 'jazz', 'Deezer alone: most of his albums are Jazz, though the first is a holiday record filed under Pop')
  assert.equal(await f.genre('Sleepy Fish', { precise: true }), 'chill', 'MusicBrainz says lo-fi')
  assert.equal(await f.genre('Soothing Spore', { precise: true }), 'chill', 'no MusicBrainz entry; Deezer says Electro but the albums are sleep music')
  assert.equal(await f.genre('inertia.', { precise: true }), 'chill', 'a tiny "Electro" producer on Deezer is background music')
  assert.equal(await f.genre('Ofenbach'), 'electronic', 'a big dance act stays Electronic & Dance')
  assert.equal(await f.genre('Laufey'), 'jazz', 'quick path: Deezer only')
  assert.equal(await f.genre('Someone', { title: 'hide (slowed + reverb)' }), 'chill')
  assert.equal(await f.genre('Nobody Knows This Artist', { precise: true }), null)
})
await test('genres: an artist who shares a name is found through a song the student played', async () => {
  assert.equal(await newFacts().genre('nightfall', { title: 'Fading Light', precise: true }), 'chill', 'the sleep producer, not the metal band')
  assert.equal(await newFacts().genre('nightfall', { title: 'Athens', precise: true }), 'metal')
  assert.equal(await newFacts().genre('nightfall', { title: 'A Song Deezer Does Not Have', precise: true }), null, 'unknown song: no guessing by name (that picked the metal band)')
  assert.notEqual(await newFacts().genre('Bing Crosby', { title: 'An Irish Lullaby Deezer Does Not Have' }), 'chill', 'a title word means nothing when Deezer doesn\'t know the song')
  assert.equal(mapTags([{ name: 'pop', count: 10 }, { name: 'vocal jazz', count: 6 }, { name: 'easy listening', count: 4 }, { name: 'traditional pop', count: 3 }], 1), 'trad-pop', 'Dean Martin style: broad "pop" first')
  assert.equal(mapTags([{ name: 'pop', count: 10 }, { name: 'dance', count: 6 }], 1), 'pop')
  assert.equal(mapTags([{ name: 'jazz', count: 12 }, { name: 'vocal jazz', count: 9 }, { name: 'traditional pop', count: 7 }], 1), 'trad-pop')
  assert.equal(mapTags([{ name: 'jazz', count: 20 }, { name: 'dixieland', count: 9 }, { name: 'trumpet', count: 6 }, { name: 'traditional pop', count: 5 }], 1), 'jazz', 'only within the top three')
  assert.equal(mapTags([{ name: 'symphonic black metal', count: 8 }], 1), 'metal', 'symphonic metal is Metal, not Classical')
})
await test('similar artists come from Deezer in order, with a falling match score', async () => {
  const list = await facts.similarArtists('Frank Sinatra')
  assert.deepEqual(list.map((a) => a.name), ['Dean Martin', 'Bing Crosby', 'Peggy Lee', 'Lofi Girl', 'Clairo'])
  assert.ok(list[0].match === 1 && list.every((a, i) => i === 0 || a.match < list[i - 1].match))
})

await test('search asks Spotify for at most 10 results (Development Mode limit)', async () => {
  assert.deepEqual(await spotify.search('zzqxv', 50), [])
})

await test('wrong or missing server Spotify credentials give a setup error, not a crash', async () => {
  const bad = createSpotify({ clientId: FAKE.spotifyId, clientSecret: 'wrong', fetch: fakeFetch([]) })
  await assert.rejects(bad.search('Juna'), (e) => e.code === 'spotify_setup' && /SPOTIFY_CLIENT_SECRET is wrong/.test(e.message))
  const missing = createSpotify({ clientId: FAKE.spotifyId, clientSecret: '', fetch: fakeFetch([]) })
  await assert.rejects(missing.search('Juna'), (e) => e.code === 'spotify_setup' && /missing/.test(e.message))
})

// ---- Message notifications (Web Push) ----
const enc = new TextEncoder()
const hmac = async (key, data) => new Uint8Array(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), data))
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length } return o }
/** A pretend phone: its own encryption keys, like a browser makes when notifications are turned on. */
async function testDevice(path) {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  const auth = crypto.getRandomValues(new Uint8Array(16))
  return { pair, pub, auth, sub: { endpoint: `https://push.example.test/${path}`, p256dh: b64url(pub), auth: b64url(auth) } }
}
/** What the phone does with a notification: undo the encryption (RFC 8291) and read the message. */
async function decrypt(device, body) {
  const salt = body.slice(0, 16), idlen = body[20], asPub = body.slice(21, 21 + idlen), sealed = body.slice(21 + idlen)
  const asKey = await crypto.subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, device.pair.privateKey, 256))
  const ikm = (await hmac(await hmac(device.auth, ecdh), cat(enc.encode('WebPush: info\0'), device.pub, asPub, new Uint8Array([1])))).slice(0, 32)
  const prk = await hmac(salt, ikm)
  const cek = (await hmac(prk, cat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16)
  const nonce = (await hmac(prk, cat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12)
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), sealed))
  assert.equal(plain[plain.length - 1], 2, 'single-record padding delimiter')
  return JSON.parse(new TextDecoder().decode(plain.slice(0, -1)))
}
/** What the push service does: check the VAPID token was signed by the key it names, for its own origin. */
async function checkVapid(headers) {
  const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(headers.Authorization)
  assert.ok(m, 'VAPID authorization header')
  const key = await crypto.subtle.importKey('raw', fromB64url(m[4]), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, fromB64url(m[3]), enc.encode(`${m[1]}.${m[2]}`)), 'signature verifies')
  const claims = JSON.parse(new TextDecoder().decode(fromB64url(m[2])))
  assert.equal(claims.aud, 'https://push.example.test')
  assert.ok(claims.exp > Date.now() / 1000 && claims.exp < Date.now() / 1000 + 24 * 3600, 'expires within a day')
  assert.ok(claims.sub.startsWith('https://'), 'contact is the app address, not a person')
  assert.equal(headers['Content-Encoding'], 'aes128gcm')
  return m[4]
}
const push = (who, body) => pushAction(body, { uid: who, db, fetch: fakeFetch(), hosts: FAKE_PUSH_HOSTS })
const sendSong = async (from, to, note = '', agoMin = 0) =>
  (await sql(`insert into songs_sent (from_id, to_id, track_id, note, created_at) values ($1, $2, 't-espresso', $3, now() - make_interval(mins => $4)) returning id`, [from, to, note, agoMin]))[0].id

await test('push: the server makes one VAPID key pair on first use and keeps it', async () => {
  const a = await push(uid, { action: 'key' }), b = await push(other, { action: 'key' })
  assert.equal(a.publicKey, b.publicKey)
  const raw = fromB64url(a.publicKey)
  assert.equal(raw.length, 65); assert.equal(raw[0], 4)
  assert.equal((await sql(`select count(*)::int n from server_keys where name = 'vapid'`))[0].n, 1)
})
await test('push: subscriptions must point at a known push service over https', async () => {
  const d = await testDevice('x')
  await assert.rejects(push(other, { action: 'subscribe', ...d.sub, endpoint: 'https://evil.example.com/steal' }), /aren’t supported/)
  await assert.rejects(push(other, { action: 'subscribe', ...d.sub, endpoint: 'http://push.example.test/x' }), /aren’t supported/)
  await assert.rejects(push(other, { action: 'subscribe', endpoint: d.sub.endpoint }), /incomplete/)
})
await test('push: a new message is sent, signed and encrypted, to the recipient’s device, once', async () => {
  const phone = await testDevice('phone-1')
  await push(other, { action: 'subscribe', ...phone.sub })
  const { publicKey } = await push(uid, { action: 'key' })
  PUSH_INBOX.length = 0
  const id = await sendSong(uid, other, 'you need this')
  assert.deepEqual(await push(uid, { action: 'notify', ids: [id] }), { sent: 1 })
  assert.equal(PUSH_INBOX.length, 1)
  assert.equal(PUSH_INBOX[0].endpoint, phone.sub.endpoint)
  assert.equal(await checkVapid(PUSH_INBOX[0].headers), publicKey)
  const msg = await decrypt(phone, PUSH_INBOX[0].body)
  assert.match(msg.title, /sent you a song$/)
  assert.match(msg.body, /^Espresso by Sabrina Carpenter\n“you need this”$/)
  assert.equal(msg.url, `/#/messages/${uid}`)
  assert.deepEqual(await push(uid, { action: 'notify', ids: [id] }), { sent: 0 }, 'never twice')
  assert.equal(PUSH_INBOX.length, 1)
})
await test('push: only the sender can trigger it, and only for fresh messages', async () => {
  PUSH_INBOX.length = 0
  const id = await sendSong(uid, other)
  assert.deepEqual(await push(other, { action: 'notify', ids: [id] }), { sent: 0 }, 'someone else’s message')
  const old = await sendSong(uid, other, '', 20)
  assert.deepEqual(await push(uid, { action: 'notify', ids: [old] }), { sent: 0 }, 'older than 10 minutes')
  assert.equal(PUSH_INBOX.length, 0)
  assert.deepEqual(await push(uid, { action: 'notify', ids: [id] }), { sent: 1 }, 'the sender still can')
})
await test('push: a device that turned notifications off is forgotten; unsubscribe removes your own only', async () => {
  const gone = await testDevice('gone')
  await push(other, { action: 'subscribe', ...gone.sub })
  await push(uid, { action: 'notify', ids: [await sendSong(uid, other)] })
  assert.equal((await sql(`select count(*)::int n from push_subscriptions where endpoint like '%/gone'`))[0].n, 0)
  await push(uid, { action: 'unsubscribe', endpoint: 'https://push.example.test/phone-1' })
  assert.equal((await sql(`select count(*)::int n from push_subscriptions where endpoint like '%/phone-1'`))[0].n, 1, 'not uid’s device')
  await push(other, { action: 'unsubscribe', endpoint: 'https://push.example.test/phone-1' })
  assert.equal((await sql(`select count(*)::int n from push_subscriptions where user_id = $1`, [other]))[0].n, 0)
})

console.log(results.join('\n'))
console.log(`\n${passed}/${results.length} passed`)
process.exit(passed === results.length ? 0 : 1)

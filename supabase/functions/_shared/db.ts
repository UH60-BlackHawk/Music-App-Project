// The database operations the server functions need, and the error type for plain-language refusals.
// Kept apart from handlers.ts so a function that needs only these (push) can be deployed without the music code.
import type { CatalogBundle, CatalogTrack } from './music.ts'
import type { PushSubscriptionKeys } from './webpush.ts'

/** The database operations the functions need. Runs with server rights (security rules bypassed), so each use is deliberate. */
export interface Db {
  trackBySpotifyId(spotifyId: string): Promise<CatalogTrack | null>
  /** Catalog songs by this artist (any case); the caller matches titles. */
  tracksByArtistName(artist: string): Promise<(CatalogTrack & { artistName: string })[]>
  artistIdByName(name: string): Promise<string | null>
  trackInfo(trackId: string): Promise<{ title: string; artist: string; spotifyId: string | null } | null>
  setTrackSpotifyId(trackId: string, spotifyId: string): Promise<void>
  insertCatalog(b: CatalogBundle): Promise<void>
  lastfmProfile(uid: string): Promise<{ username: string | null; syncedAt: number | null }>
  /** Link a Last.fm account to a student. Throws if it's already linked to someone else. */
  linkLastfm(uid: string, username: string): Promise<void>
  finishLastfmSync(uid: string, syncedAt: number | null, nowPlaying: string | null): Promise<void>
  insertListens(uid: string, plays: { trackId: string; at: number }[]): Promise<number>
  /** Every song this student has played (newest first, capped), with its artist. */
  listenHistory(uid: string): Promise<{ title: string; artist: string; artistId: string; genre: string; at: number }[]>
  /** When suggestions last ran, and the genres this student keeps out of For You (background listening). */
  suggestProfile(uid: string): Promise<{ suggestedAt: number | null; quietGenres: string[] }>
  /** Replace this student's suggestions and stamp the time. */
  saveSuggestions(uid: string, rows: { trackId: string; seed: string; score: number }[], at: number): Promise<void>
  /**
   * Artists whose genre hasn't been looked up yet, with one of their song titles (to tell apart artists who
   * share a name): `first` ids before any others, or only those with `onlyFirst`.
   */
  artistsNeedingGenre(first: string[], limit: number, onlyFirst?: boolean): Promise<{ id: string; name: string; title?: string }[]>
  /** Genre of each named artist already in the catalog (lower-case name -> genre). */
  genresByArtistName(names: string[]): Promise<Record<string, string>>
  /** Record a looked-up genre (null: nothing useful found; only mark it as checked). Leaves admin-locked genres alone. */
  setArtistGenre(id: string, genre: string | null): Promise<void>
  /** A server-only value (server_keys), e.g. the VAPID key pair for notifications; null if not made yet. */
  serverKey(name: string): Promise<unknown | null>
  /** Save a server-only value unless one is already saved under that name. */
  saveServerKey(name: string, value: unknown): Promise<void>
  /** Remember a device for notifications (an endpoint belongs to one student: the latest to subscribe it). */
  savePushSubscription(uid: string, sub: PushSubscriptionKeys): Promise<void>
  /** Forget a device (only if it's this student's, when uid is given). */
  deletePushSubscription(endpoint: string, uid?: string): Promise<void>
  pushSubscriptions(uid: string): Promise<PushSubscriptionKeys[]>
  /**
   * Of these message ids: the ones this student sent to someone in the last 10 minutes that haven't been
   * notified yet. Marks them notified in the same step, so each message is notified at most once.
   */
  claimNewMessages(uid: string, ids: string[]): Promise<{ id: string; toId: string; trackId: string; note: string }[]>
  /** The name to show for a student (their name, else their handle). */
  displayName(uid: string): Promise<string>
}

export class UserError extends Error {}

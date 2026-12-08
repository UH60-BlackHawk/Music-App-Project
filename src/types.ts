export type ID = string
export type Privacy = 'school' | 'friends' | 'private'
export type ThemeId = 'nobles' | 'sleek' | 'fantasy' | 'urban' | 'fleur' | 'hyperpop' | 'emo'
  | 'vintage' | 'ocean' | 'garden' | 'country' | 'poppunk' | 'typewriter' | 'darkfantasy' | 'medieval' | 'wizard' | 'glass' | 'cartoon'
  | 'jazz' | 'fall' | 'winter' | 'spring' | 'summer'
export type ItemType = 'track' | 'album'

export interface Artist { id: ID; name: string; genre: string; spotifyId?: string }
export interface Album { id: ID; title: string; artistId: ID; year: number; spotifyId?: string }
export interface Track { id: ID; title: string; artistId: ID; albumId: ID; dur: number; spotifyId?: string }
/** Songs, albums and artists added at runtime (from Spotify) on top of the built-in sample catalog. */
export interface CatalogExtra { artists: Artist[]; albums: Album[]; tracks: Track[] }
/** What was last pulled from the user's real Spotify account. */
export interface SpotifySync { at: number; plays: number; topArtists: ID[]; topTracks: ID[] }

export interface User {
  id: ID
  name: string
  handle: string
  email: string
  classYear: number
  color: string
  /** Optional profile photo: a small square JPEG data URL. Initials on `color` are shown without one. */
  photo?: string
  bio: string
  privacy: Privacy
  sharingPaused: boolean
  leaderboardOptIn: boolean
  spotify: boolean
  favoriteAlbums: ID[]
  /** Genres the student picked as favourites (ids from GENRES). Boosts For You and powers the "My genres" filter. */
  genres?: string[]
  /** Genres played in the background (sleep, study) that don't shape For You. Unset = Lo-fi & Chill (QUIET_DEFAULT). */
  quietGenres?: string[]
  badges: string[]
  nowPlaying?: ID
  /** Verified Last.fm username (linked by the server after Last.fm sign-in). Live mode only. */
  lastfm?: string
  /** Set once real Spotify data has been imported; absent in sample mode. */
  spotifySync?: SpotifySync
}

export interface Listen { id: ID; userId: ID; trackId: ID; at: number }
export interface Rating { id: ID; userId: ID; itemType: ItemType; itemId: ID; stars: number; review: string; at: number; hidden?: boolean }
/**
 * A song sent by one student. toId null = posted to the feed; otherwise it is a direct message.
 * clipStart is the chosen 30s "best part" in seconds, or null for a plain share. Never stores audio.
 */
export interface Rec { id: ID; fromId: ID; toId: ID | null; trackId: ID; clipStart: number | null; note: string; at: number; read?: boolean; hidden?: boolean }
export interface Comment { id: ID; userId: ID; targetId: ID; text: string; at: number; hidden?: boolean }
export interface Report { id: ID; reporterId: ID; kind: 'comment' | 'review' | 'user' | 'rec'; targetId: ID; reason: string; at: number; status: 'open' | 'removed' | 'dismissed' }
export interface DailyConfig { mode: 'manual' | 'auto'; metric: 'shared' | 'rated'; trackId: ID; albumId: ID }

export interface NmaCategory { id: ID; name: string; type: ItemType; icon: string; active: boolean }
export interface Nomination { id: ID; categoryId: ID; itemId: ID; userId: ID; at: number }
export interface Vote { categoryId: ID; userId: ID; itemId: ID }
export interface Proposal { id: ID; userId: ID; name: string; status: 'open' | 'approved' | 'declined' }
export interface HallEntry { id: ID; season: string; category: string; icon: string; itemType: ItemType; itemId: ID; nominatorId: ID | null }
export interface Flag { id: ID; text: string; detail: string; status: 'open' | 'cleared' | 'voided' }
export type NmaPhase = 'nominations' | 'voting' | 'reveal'
export interface Nma {
  season: string
  phase: NmaPhase
  closesAt: number
  categories: NmaCategory[]
  nominations: Nomination[]
  votes: Vote[]
  proposals: Proposal[]
  ballot: Record<ID, ID[]>
  winners: Record<ID, { itemId: ID; nominatorId: ID | null }>
  hall: HallEntry[]
  flags: Flag[]
}

export interface PredCategory { id: ID; name: string; nominees: string[]; winner: string | null }
export interface PredEvent { id: ID; name: string; note: string; startsAt: number; locked: boolean; categories: PredCategory[] }
export interface Pick { eventId: ID; categoryId: ID; userId: ID; nominee: string }

/** A For You candidate the server found on Last.fm for this student: a song similar to `seed` (an artist they play). */
export interface SuggestionSeed { trackId: ID; seed: string; score: number }

export interface Data {
  seededAt: number
  /** Sample mode only: genres an admin set by hand (live mode saves them on the artist in the database). */
  genreOverrides?: Record<ID, string>
  /** Live mode only: For You candidates from the server (similar artists' songs). Ranked in src/lib/recs.ts. */
  suggestions?: SuggestionSeed[]
  /** Real songs imported from Spotify, re-registered into the catalog on load. */
  catalogExtra?: CatalogExtra
  signedIn: boolean
  onboarded: boolean
  theme: ThemeId
  admin: boolean
  users: Record<ID, User>
  follows: [ID, ID][]
  blocks: ID[]
  listens: Listen[]
  ratings: Rating[]
  recs: Rec[]
  comments: Comment[]
  reports: Report[]
  daily: DailyConfig
  nma: Nma
  events: PredEvent[]
  picks: Pick[]
}

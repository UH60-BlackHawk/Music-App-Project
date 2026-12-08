import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { CatalogExtra, Data, ID, ItemType, NmaPhase, Privacy, Report, ThemeId, User } from './types'
import { buildSeed, DAY, emptyLiveData, genListens, ME_TASTES, mulberry32, seedNominations, uid } from './data/seed'
import { LIVE, liveHooks } from './services/mode'
import { artists, registerCatalog, tid, tracks } from './data/catalog'
import type { SpotifyImport } from './services/spotify'

interface Actions {
  signIn(email: string, name: string, classYear: number): void
  signOut(): void
  finishOnboarding(): void
  resetDemo(): void
  setTheme(t: ThemeId): void
  setAdmin(on: boolean): void
  updateMe(patch: Partial<User>): void
  connect(): number
  applySpotifyImport(d: SpotifyImport): void
  /** Admin: set an artist's genre by hand (locked against automatic lookups in live mode). */
  setArtistGenre(artistId: ID, genre: string): void
  /** Add songs (e.g. picked from Spotify search) to the catalog; in live mode they're saved to the shared catalog. */
  addCatalog(extra: CatalogExtra): void
  disconnect(): void
  toggleFollow(id: ID): void
  block(id: ID): void
  unblock(id: ID): void
  rate(itemType: ItemType, itemId: ID, stars: number, review: string): void
  recommend(trackId: ID, toId: ID | null, clipStart: number | null, note: string): void
  share(trackId: ID, toIds: ID[], note: string): void
  markThreadRead(otherId: ID): void
  comment(targetId: ID, text: string): void
  report(kind: Report['kind'], targetId: ID, reason: string): void
  resolveReport(id: ID, remove: boolean): void
  setDaily(patch: Partial<Data['daily']>): void
  nominate(categoryId: ID, itemId: ID): void
  vote(categoryId: ID, itemId: ID): void
  proposeCategory(name: string): void
  decideProposal(id: ID, approve: boolean): void
  addCategory(name: string, type: ItemType): void
  toggleCategory(id: ID): void
  setPhase(phase: NmaPhase): void
  resolveFlag(id: ID, status: 'cleared' | 'voided'): void
  pick(eventId: ID, categoryId: ID, nominee: string): void
  addNominee(eventId: ID, categoryId: ID, nominee: string): void
  setWinner(eventId: ID, categoryId: ID, nominee: string | null): void
  toggleLock(eventId: ID): void
}
export type Store = Data & Actions

export const useStore = create<Store>()(
  persist(
    (set, get) => {
      const me = (patch: Partial<User>) => set((s) => ({ users: { ...s.users, me: { ...s.users.me, ...patch } } }))
      // Prototype only: a classmate sometimes sends a song back a few seconds after you message them.
      const simulateReply = (toId: ID, sentTrack: ID) => {
        if (LIVE) return
        if (Math.random() > 0.7) return
        setTimeout(() => {
          const st = get()
          if (st.blocks.includes(toId) || !st.users[toId]) return
          const counts: Record<ID, number> = {}
          st.listens.forEach((l) => { if (l.userId === toId && l.trackId !== sentTrack) counts[l.trackId] = (counts[l.trackId] ?? 0) + 1 })
          const top = Object.keys(counts).sort((a, b) => counts[b] - counts[a]).slice(0, 8)
          const trackId = top[Math.floor(Math.random() * top.length)]
          if (!trackId) return
          const notes = ['ok this is so good', 'adding to my playlist rn', 'in return:', 'you might like this one too', 'been on repeat all week', '']
          const clipStart = Math.random() < 0.5 ? Math.floor(Math.random() * Math.max(1, tracks[trackId].dur - 30)) : null
          set((s) => ({ recs: [{ id: uid(), fromId: toId, toId: 'me', trackId, clipStart, note: notes[Math.floor(Math.random() * notes.length)], at: Date.now(), read: false }, ...s.recs] }))
        }, 3500 + Math.random() * 3500)
      }
      const badge = (b: string) => { const u = get().users.me; if (!u.badges.includes(b)) me({ badges: [...u.badges, b] }) }
      return {
        ...(LIVE ? emptyLiveData() : buildSeed()),
        signIn: (email, name, classYear) => {
          // In live mode the account already exists (the backend created it on sign-in); just name it.
          if (LIVE) return void (me({ name, classYear }), set({ signedIn: true }))
          const handle = email.split('@')[0].toLowerCase()
          me({ email: email.toLowerCase(), name, handle, classYear })
          set({ signedIn: true })
        },
        signOut: () => {
          if (!LIVE) return set({ signedIn: false })
          const theme = get().theme
          void liveHooks.signOut?.().then(() => set({ ...emptyLiveData(), theme }))
        },
        finishOnboarding: () => set({ onboarded: true }),
        resetDemo: () => { if (!LIVE) set({ ...buildSeed() }) },
        setTheme: (theme) => set({ theme }),
        setAdmin: (admin) => set({ admin }),
        setArtistGenre: (artistId, genre) => {
          if (!get().admin || !artists[artistId]) return
          artists[artistId].genre = genre
          if (LIVE) return void liveHooks.setArtistGenre?.(artistId, genre)
          set((s) => ({ genreOverrides: { ...(s.genreOverrides ?? {}), [artistId]: genre } }))
        },
        updateMe: me,
        connect: () => {
          if (LIVE) return 0 // live mode never invents listening data
          const s = get()
          let added = 0
          if (!s.listens.some((l) => l.userId === 'me')) {
            // Mock import of "recently played" — a real provider would call services/spotify.ts here.
            const ls = genListens('me', ME_TASTES, 110, mulberry32(4242), Date.now())
            added = ls.length
            set({ listens: [...s.listens, ...ls].sort((a, b) => b.at - a.at) })
          }
          me({ spotify: true, nowPlaying: tid('Pink + White') })
          return added
        },
        addCatalog: (extra) => {
          registerCatalog(extra)
          set((s) => {
            const prev = s.catalogExtra ?? { artists: [], albums: [], tracks: [] }
            const add = <T extends { id: ID }>(a: T[], b: T[]) => [...a, ...b.filter((x) => !a.some((y) => y.id === x.id))]
            return { catalogExtra: { artists: add(prev.artists, extra.artists), albums: add(prev.albums, extra.albums), tracks: add(prev.tracks, extra.tracks) } }
          })
        },
        applySpotifyImport: (d) => {
          registerCatalog(d.catalog)
          set((s) => {
            const prev = s.catalogExtra ?? { artists: [], albums: [], tracks: [] }
            const add = <T extends { id: ID }>(a: T[], b: T[]) => [...a, ...b.filter((x) => !a.some((y) => y.id === x.id))]
            const catalogExtra = { artists: add(prev.artists, d.catalog.artists), albums: add(prev.albums, d.catalog.albums), tracks: add(prev.tracks, d.catalog.tracks) }
            // Real plays replace the sample ones the first time; after that new plays are merged in (Spotify only returns the latest 50).
            const firstReal = !s.users.me.spotifySync && !LIVE // sample plays only exist in sample mode
            const mine = firstReal ? [] : s.listens.filter((l) => l.userId === 'me')
            const known = new Set(mine.map((l) => `${l.trackId}@${l.at}`))
            const fresh = d.plays.filter((p) => !known.has(`${p.trackId}@${p.at}`)).map((p) => ({ id: `me-sp-${p.trackId}-${p.at}`, userId: 'me', trackId: p.trackId, at: p.at }))
            const listens = [...s.listens.filter((l) => l.userId !== 'me'), ...mine, ...fresh].sort((a, b) => b.at - a.at)
            const sync = { at: Date.now(), plays: (firstReal ? 0 : s.users.me.spotifySync?.plays ?? 0) + fresh.length, topArtists: d.topArtists, topTracks: d.topTracks }
            return { catalogExtra, listens, users: { ...s.users, me: { ...s.users.me, spotify: true, nowPlaying: d.nowPlaying, spotifySync: sync } } }
          })
        },
        disconnect: () => me({ spotify: false, nowPlaying: undefined }),
        toggleFollow: (id) => set((s) => {
          const on = s.follows.some((f) => f[0] === 'me' && f[1] === id)
          return { follows: on ? s.follows.filter((f) => !(f[0] === 'me' && f[1] === id)) : [...s.follows, ['me', id]] }
        }),
        block: (id) => set((s) => ({
          blocks: [...new Set([...s.blocks, id])],
          follows: s.follows.filter((f) => !((f[0] === 'me' && f[1] === id) || (f[0] === id && f[1] === 'me'))),
        })),
        unblock: (id) => set((s) => ({ blocks: s.blocks.filter((b) => b !== id) })),
        rate: (itemType, itemId, stars, review) => set((s) => ({
          ratings: [
            { id: `me:${itemType}:${itemId}`, userId: 'me', itemType, itemId, stars, review, at: Date.now() },
            ...s.ratings.filter((r) => !(r.userId === 'me' && r.itemType === itemType && r.itemId === itemId)),
          ],
        })),
        recommend: (trackId, toId, clipStart, note) => {
          set((s) => ({ recs: [{ id: uid(), fromId: 'me', toId, trackId, clipStart, note, at: Date.now(), read: true }, ...s.recs] }))
          if (toId) simulateReply(toId, trackId)
        },
        share: (trackId, toIds, note) => {
          const now = Date.now()
          set((s) => ({ recs: [...toIds.map((toId, i) => ({ id: uid(), fromId: 'me', toId, trackId, clipStart: null, note, at: now + i, read: true })), ...s.recs] }))
          toIds.forEach((toId) => simulateReply(toId, trackId))
        },
        markThreadRead: (otherId) => set((s) => (s.recs.some((r) => r.fromId === otherId && r.toId === 'me' && !r.read)
          ? { recs: s.recs.map((r) => (r.fromId === otherId && r.toId === 'me' && !r.read ? { ...r, read: true } : r)) }
          : {})),
        comment: (targetId, text) => set((s) => ({ comments: [...s.comments, { id: uid(), userId: 'me', targetId, text, at: Date.now() }] })),
        report: (kind, targetId, reason) => set((s) => ({ reports: [{ id: uid(), reporterId: 'me', kind, targetId, reason, at: Date.now(), status: 'open' }, ...s.reports] })),
        resolveReport: (id, remove) => LIVE ? void liveHooks.resolveReport?.(id, remove) : set((s) => {
          const r = s.reports.find((x) => x.id === id)
          if (!r) return {}
          const reports = s.reports.map((x) => (x.id === id ? { ...x, status: remove ? ('removed' as const) : ('dismissed' as const) } : x))
          if (!remove) return { reports }
          return {
            reports,
            comments: r.kind === 'comment' ? s.comments.map((c) => (c.id === r.targetId ? { ...c, hidden: true } : c)) : s.comments,
            ratings: r.kind === 'review' ? s.ratings.map((c) => (c.id === r.targetId ? { ...c, hidden: true } : c)) : s.ratings,
            recs: r.kind === 'rec' ? s.recs.map((c) => (c.id === r.targetId ? { ...c, hidden: true } : c)) : s.recs,
            // For a reported profile, "remove" takes down the profile photo.
            users: r.kind === 'user' && s.users[r.targetId] ? { ...s.users, [r.targetId]: { ...s.users[r.targetId], photo: undefined } } : s.users,
          }
        }),
        setDaily: (patch) => set((s) => ({ daily: { ...s.daily, ...patch } })),

        // ---- Nobles Music Awards ----
        nominate: (categoryId, itemId) => {
          set((s) => ({
            nma: {
              ...s.nma,
              nominations: [...s.nma.nominations.filter((n) => !(n.userId === 'me' && n.categoryId === categoryId)), { id: uid(), categoryId, itemId, userId: 'me', at: Date.now() }],
            },
          }))
          badge('Nominator')
        },
        vote: (categoryId, itemId) => {
          // One vote per student per category; re-voting replaces the earlier vote until voting closes.
          set((s) => ({ nma: { ...s.nma, votes: [...s.nma.votes.filter((v) => !(v.userId === 'me' && v.categoryId === categoryId)), { categoryId, userId: 'me', itemId }] } }))
          badge('Voter')
        },
        proposeCategory: (name) => set((s) => ({ nma: { ...s.nma, proposals: [...s.nma.proposals, { id: uid(), userId: 'me', name, status: 'open' }] } })),
        decideProposal: (id, approve) => set((s) => {
          const p = s.nma.proposals.find((x) => x.id === id)
          if (!p) return {}
          return {
            nma: {
              ...s.nma,
              proposals: s.nma.proposals.map((x) => (x.id === id ? { ...x, status: approve ? ('approved' as const) : ('declined' as const) } : x)),
              categories: approve ? [...s.nma.categories, { id: uid(), name: p.name, type: 'track' as const, icon: 'sparkle', active: true }] : s.nma.categories,
            },
          }
        }),
        addCategory: (name, type) => set((s) => ({ nma: { ...s.nma, categories: [...s.nma.categories, { id: uid(), name, type, icon: 'sparkle', active: true }] } })),
        toggleCategory: (id) => set((s) => ({ nma: { ...s.nma, categories: s.nma.categories.map((c) => (c.id === id ? { ...c, active: !c.active } : c)) } })),
        setPhase: (phase) => {
          if (LIVE) return void liveHooks.setPhase?.(phase)
          const s = get()
          const n = s.nma
          const cats = n.categories.filter((c) => c.active)
          const now = Date.now()
          if (phase === 'nominations') {
            const mine = n.nominations.filter((x) => x.userId === 'me')
            set({
              nma: { ...n, phase, closesAt: now + 3 * DAY, nominations: [...seedNominations(now), ...mine], votes: [], ballot: {}, winners: {}, hall: n.hall.filter((h) => h.season !== n.season) },
            })
          } else if (phase === 'voting') {
            const rng = mulberry32(99)
            const ballot: Record<ID, ID[]> = {}
            const votes = n.votes.filter((v) => v.userId === 'me')
            for (const c of cats) {
              const counts: Record<ID, number> = {}
              n.nominations.filter((x) => x.categoryId === c.id).forEach((x) => (counts[x.itemId] = (counts[x.itemId] ?? 0) + 1))
              ballot[c.id] = Object.keys(counts).sort((a, b) => counts[b] - counts[a]).slice(0, 4)
              if (!ballot[c.id].length) continue
              // Simulated classmates voting (prototype only).
              Object.keys(s.users).filter((u) => u !== 'me').forEach((userId) => {
                const i = Math.min(ballot[c.id].length - 1, Math.floor(Math.pow(rng(), 1.5) * ballot[c.id].length))
                votes.push({ categoryId: c.id, userId, itemId: ballot[c.id][i] })
              })
            }
            set({ nma: { ...n, phase, closesAt: now + 2 * DAY, ballot, votes: votes.filter((v) => ballot[v.categoryId]?.includes(v.itemId)), winners: {}, hall: n.hall.filter((h) => h.season !== n.season) } })
          } else {
            if (!Object.keys(n.ballot).length) { get().setPhase('voting'); return get().setPhase('reveal') }
            const winners: Data['nma']['winners'] = {}
            const hall = n.hall.filter((h) => h.season !== n.season)
            let calledIt = false
            for (const c of cats) {
              const b = n.ballot[c.id]
              if (!b?.length) continue
              const counts: Record<ID, number> = {}
              n.votes.filter((v) => v.categoryId === c.id).forEach((v) => (counts[v.itemId] = (counts[v.itemId] ?? 0) + 1))
              const itemId = [...b].sort((x, y) => (counts[y] ?? 0) - (counts[x] ?? 0))[0]
              const noms = n.nominations.filter((x) => x.categoryId === c.id && x.itemId === itemId && x.userId !== 'auto').sort((x, y) => x.at - y.at)
              const mine = noms.find((x) => x.userId === 'me')
              if (mine) calledIt = true
              const nominatorId = mine ? 'me' : noms[0]?.userId ?? null
              winners[c.id] = { itemId, nominatorId }
              hall.unshift({ id: `h-${n.season}-${c.id}`, season: n.season, category: c.name, icon: c.icon, itemType: c.type, itemId, nominatorId })
            }
            set({ nma: { ...n, phase, winners, hall } })
            if (calledIt) badge('Called It')
          }
        },
        resolveFlag: (id, status) => set((s) => ({ nma: { ...s.nma, flags: s.nma.flags.map((f) => (f.id === id ? { ...f, status } : f)) } })),

        // ---- Predictions (free virtual points only) ----
        pick: (eventId, categoryId, nominee) => set((s) => {
          const ev = s.events.find((e) => e.id === eventId)
          if (!ev || ev.locked || Date.now() >= ev.startsAt) return {}
          return { picks: [...s.picks.filter((p) => !(p.userId === 'me' && p.eventId === eventId && p.categoryId === categoryId)), { eventId, categoryId, userId: 'me', nominee }] }
        }),
        addNominee: (eventId, categoryId, nominee) => set((s) => ({
          events: s.events.map((e) => (e.id !== eventId ? e : { ...e, categories: e.categories.map((c) => (c.id !== categoryId ? c : { ...c, nominees: [...c.nominees, nominee] })) })),
        })),
        setWinner: (eventId, categoryId, winner) => set((s) => ({
          events: s.events.map((e) => (e.id !== eventId ? e : { ...e, categories: e.categories.map((c) => (c.id !== categoryId ? c : { ...c, winner })) })),
        })),
        toggleLock: (eventId) => set((s) => ({ events: s.events.map((e) => (e.id === eventId ? { ...e, locked: !e.locked } : e)) })),
      }
    },
    {
      // Live mode keeps only per-device preferences in the browser; everything else comes from the backend.
      name: LIVE ? 'aux-live-v1' : 'aux-v3',
      partialize: (s) => (LIVE ? ({ theme: s.theme, onboarded: s.onboarded } as unknown as Store) : s),
      // Bump `version` and add a step here to upgrade saved data in place, instead of renaming the key (which wipes it).
      version: 2,
      migrate: (saved, from) => {
        const st = saved as Data
        if (!LIVE && from < 1) {
          // v1: classmates gained favourite genres.
          const fresh = buildSeed().users
          for (const id of Object.keys(st.users ?? {})) if (id !== 'me' && !st.users[id].genres) st.users[id] = { ...st.users[id], genres: fresh[id]?.genres ?? [] }
        }
        if (from < 2 && st.users) {
          // v2: "Classics" was split into real genres (Dec 2026). Classmates get their new genres from the seed;
          // your own "Classics" becomes Jazz, its closest real genre (change it in Settings).
          const fresh = LIVE ? {} : buildSeed().users
          const swap = (gs?: string[]) => gs && [...new Set(gs.map((g) => (g === 'classic' ? 'jazz' : g)))]
          for (const id of Object.keys(st.users)) {
            const u = st.users[id]
            st.users[id] = { ...u, genres: id !== 'me' && fresh[id] ? fresh[id].genres : swap(u.genres), quietGenres: swap(u.quietGenres) }
          }
        }
        return st as Store
      },
      // Imported Spotify songs live in saved state; put them back into the catalog before anything renders,
      // and drop any saved references to songs that are no longer known (so a lost import can't crash a screen).
      onRehydrateStorage: () => (st) => {
        if (!st || LIVE) return
        registerCatalog(st.catalogExtra)
        for (const [id, g] of Object.entries(st.genreOverrides ?? {})) if (artists[id]) artists[id].genre = g
        if (st.listens.some((l) => !tracks[l.trackId])) useStore.setState({ listens: st.listens.filter((l) => tracks[l.trackId]) })
      },
    },
  ),
)

export type { Privacy }

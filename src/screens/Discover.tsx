import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useStore } from '../store'
import { albumList, artistOf, artists, genreLabel, trackList, type GenreFilter } from '../data/catalog'
import { forYou, friendsInto } from '../lib/recs'
import { isFollowing } from '../lib/select'
import { Avatar, Cover, Empty, GenreFilterBar, Icon, Section, SpotifyResults, TrackRow } from '../components/ui'
import { ShareButton } from '../components/Share'
import { useSuggestStatus } from '../services/suggest'
import { LIVE } from '../services/mode'

export function FollowButton({ id }: { id: string }) {
  const s = useStore()
  if (id === 'me' || s.blocks.includes(id)) return null
  const on = isFollowing(s, 'me', id)
  return <button className={`btn sm ${on ? '' : 'primary'}`} onClick={() => s.toggleFollow(id)}>{on ? 'Following' : isFollowing(s, id, 'me') ? 'Follow back' : 'Follow'}</button>
}

export default function Discover() {
  const s = useStore()
  const [q, setQ] = useState('')
  const nav = useNavigate()
  const noLastfm = useSuggestStatus((x) => x.unavailable)
  const deps = [s.listens, s.ratings, s.recs, s.follows, s.blocks, s.users, s.suggestions, s.catalogExtra]
  const [genre, setGenre] = useState<GenreFilter>('all')
  const fy = useMemo(() => forYou(s, 10, genre), [...deps, genre])
  const into = useMemo(() => friendsInto(s, 8, genre), [...deps, genre])
  const where = genre === 'all' ? '' : genre === 'mine' ? ' in your genres' : ` in ${genreLabel(genre)}`
  const ql = q.trim().toLowerCase()
  const localTracks = ql ? trackList.filter((t) => `${t.title} ${artistOf(t).name}`.toLowerCase().includes(ql)).slice(0, 8) : []
  const people = Object.values(s.users).filter((u) => u.id !== 'me' && !s.blocks.includes(u.id))

  return (
    <>
      <header className="pagehead"><h1>Discover</h1></header>
      <label className="search"><Icon name="search" size={18} /><input placeholder="Songs, classmates, or a Spotify link" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" /></label>

      {ql ? (
        <div className="stack">
          <div className="list">
            {localTracks.map((t) => (
              <TrackRow key={t.id} track={t} right={<ShareButton trackId={t.id} />} />
            ))}
            <SpotifyResults q={q} shown={localTracks.map((t) => t.id)} onPick={(id) => nav(`/track/${id}`)} />
            {albumList.filter((a) => `${a.title} ${artists[a.artistId].name}`.toLowerCase().includes(ql)).slice(0, 5).map((a) => (
              <div className="row" key={a.id}>
                <Link className="row-main" to={`/album/${a.id}`}>
                  <Cover id={a.id} size={46} />
                  <span className="row-text"><span className="row-title">{a.title}</span><span className="row-sub">Album · {artists[a.artistId].name}</span></span>
                </Link>
              </div>
            ))}
            {people.filter((u) => `${u.name} ${u.handle}`.toLowerCase().includes(ql)).map((u) => (
              <div className="row" key={u.id}>
                <Link className="row-main" to={`/profile/${u.id}`}>
                  <Avatar user={u} size={46} />
                  <span className="row-text"><span className="row-title">{u.name}</span><span className="row-sub">@{u.handle} · ’{String(u.classYear).slice(2)}</span></span>
                </Link>
                <span className="row-right"><FollowButton id={u.id} /></span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          <GenreFilterBar value={genre} onChange={setGenre} />
          <Section title="For You" kicker="New to you, from your listening + classmates">
            <div className="list">
              {fy.length ? fy.map(({ track, reason }) => (
                <TrackRow key={track.id} track={track} sub={<>{artistOf(track).name} · <em className="reason">{reason}</em></>} />
              )) : <Empty>{genre === 'all' ? 'Connect Spotify or Last.fm and follow classmates to get picks.' : `No new picks${where} right now.`}</Empty>}
            </div>
            {LIVE && noLastfm && s.admin && <p className="fine">Admin: similar-artist picks and genre tags switch on once the Last.fm API key is added (setup guide, Part C and D).</p>}
          </Section>

          <Section title="Your Friends Are Into" kicker="This week">
            <div className="chips">
              {into.artists.map(({ artist, friends }) => <span className="chip static" key={artist.id}>{artist.name}<b>{friends}</b></span>)}
            </div>
            {!into.songs.length && <Empty>Your friends haven’t played anything{where} this week.</Empty>}
            <div className="carousel">
              {into.songs.map(({ track, reason }) => (
                <Link key={track.id} to={`/track/${track.id}`} className="tile">
                  <Cover id={track.id} size={132} />
                  <b>{track.title}</b>
                  <span>{artistOf(track).name}</span>
                  <em className="reason">{reason}</em>
                </Link>
              ))}
            </div>
          </Section>

          <Section title="Classmates">
            <div className="list">
              {people.map((u) => (
                <div className="row" key={u.id}>
                  <Link className="row-main" to={`/profile/${u.id}`}>
                    <Avatar user={u} size={46} />
                    <span className="row-text"><span className="row-title">{u.name}</span><span className="row-sub">’{String(u.classYear).slice(2)}{u.bio ? ` · ${u.bio}` : ''}</span></span>
                  </Link>
                  <span className="row-right"><FollowButton id={u.id} /></span>
                </div>
              ))}
            </div>
          </Section>
        </>
      )}
    </>
  )
}

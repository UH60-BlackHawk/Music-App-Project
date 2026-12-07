-- Aux: similar-music suggestions for For You, and genre tagging from Last.fm.
--
-- Spotify stopped giving genres and recommendations to Development Mode apps (2026), so the server asks
-- Last.fm: for each student, similar artists to the ones they play and those artists' best-known songs
-- (stored here as candidates; the app's own algorithm ranks them), and for each artist, its genre tags.

-- When Last.fm tags were last looked up for this artist (null = not yet). The built-in sample artists
-- have hand-picked genres, so they count as checked.
alter table public.artists add column genre_checked_at timestamptz;
update public.artists set genre_checked_at = now() where id not like 'ar-sp-%' and id not like 'ar-lf-%';

-- When the server last refreshed this student's suggestions (so it runs at most every few hours).
-- Students can't write it: profile updates are limited to the columns granted in 0001.
alter table public.profiles add column suggested_at timestamptz;

-- Candidate songs for one student. Only the server writes them; each student reads only their own.
create table public.suggestions (
  user_id uuid not null references public.profiles (id) on delete cascade,
  track_id text not null references public.tracks (id) on delete cascade,
  seed text not null,          -- the artist this is similar to (or by, for "More from …")
  score real not null,         -- 0..1, how strong the similarity is
  created_at timestamptz not null default now(),
  primary key (user_id, track_id)
);
alter table public.suggestions enable row level security;
create policy suggestions_read_own on public.suggestions for select to authenticated using (user_id = auth.uid());
grant select on public.suggestions to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.suggestions to service_role;
  end if;
end $$;

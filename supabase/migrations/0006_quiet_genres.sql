-- Aux: genres a student plays in the background (sleep, study, lo-fi) that shouldn't shape their For You.
-- Plays in these genres still count as "heard", but don't count toward taste, aren't used to find similar
-- artists, and aren't suggested. Lo-fi & Chill is quiet by default; students change it in Settings.
alter table public.profiles add column quiet_genres text[] not null default '{chill}';
grant update (quiet_genres) on public.profiles to authenticated;

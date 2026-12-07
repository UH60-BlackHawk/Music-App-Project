-- Aux: "Classics" is replaced by real genres (Jazz, Blues, Soul & Funk, Classical, Country, Metal, Alternative,
-- Electronic & Dance, Latin, K-Pop, Reggae, alongside the existing ones). Dec 2026, on the owner's request.

-- Sample catalog artists that were "Classics" (or are better described by a new genre).
update public.artists set genre = 'rock' where id = 'ar-fleetwood-mac';
update public.artists set genre = 'hip-hop' where id = 'ar-outkast';
update public.artists set genre = 'country' where id = 'ar-zach-bryan';

-- Artists tagged from Last.fm with the old rules get looked up again with the new ones.
update public.artists set genre_checked_at = null where id like 'ar-sp-%' or id like 'ar-lf-%';
update public.artists set genre = 'pop' where genre = 'classic';

-- Students' favourite and "keep out of my picks" genres: Classics becomes Jazz, its closest real genre.
update public.profiles set genres = array_replace(genres, 'classic', 'jazz') where 'classic' = any (genres);
update public.profiles set quiet_genres = array_replace(quiet_genres, 'classic', 'jazz') where 'classic' = any (quiet_genres);

-- Aux: look up imported artists' genres again with the improved lookup (Dec 2026): artists are now found
-- through a song the student played (so look-alike names aren't mixed up), small "Electro" producers on Deezer
-- count as Lo-fi & Chill, and "symphonic metal" is Metal. Genres stay as they are until each is re-checked.
update public.artists set genre_checked_at = null where id like 'ar-sp-%' or id like 'ar-lf-%';

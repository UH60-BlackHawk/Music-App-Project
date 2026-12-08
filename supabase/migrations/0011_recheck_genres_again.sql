-- Aux: look up imported artists' genres again (Dec 2026) after fixing: Traditional Pop for singers whose top
-- tags are "pop" or "jazz" (Dean Martin, Doris Day), similar artists known only as "pop" taking the genre of the
-- artist they're similar to, title words only counting for small artists Deezer knows (Bing Crosby's lullaby),
-- and song matches having to match the title (the "nightfall" namesake). Admin-set genres are left alone.
update public.artists set genre = 'pop', genre_checked_at = null
 where (id like 'ar-sp-%' or id like 'ar-lf-%') and not genre_locked;

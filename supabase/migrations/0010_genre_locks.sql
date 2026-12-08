-- Aux: admins can set an artist's genre by hand (Dec 2026, owner's request). A hand-set genre is locked:
-- automatic lookups (the music function) never change it, and future "look everything up again" resets must
-- leave locked artists alone (`... and not genre_locked`). Admins already have update rights on artists
-- ("admin fixes catalog" in 0001); students can't change genres.
alter table public.artists add column genre_locked boolean not null default false;

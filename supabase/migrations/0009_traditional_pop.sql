-- Aux: new genre "Traditional Pop" (Frank Sinatra, Dean Martin, Bing Crosby, Doris Day…; Dec 2026, owner's
-- choice), and fixes to genre lookups (a famous singer's lullaby isn't sleep music; an artist whose song can't
-- be found isn't guessed by name; bands named after a leader take the leader's genre). Imported artists start
-- again from "pop" (unknown) and are looked up again, most-played first, before each student's next picks.
update public.artists set genre = 'pop', genre_checked_at = null where id like 'ar-sp-%' or id like 'ar-lf-%';

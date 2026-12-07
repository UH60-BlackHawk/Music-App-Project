// Edge Function: For You candidates and artist genres from free public music data (Deezer, MusicBrainz).
// Needs no secrets. See musicAction in ../_shared/handlers.ts.
import { musicAction } from '../_shared/handlers.ts'
import { createDeezer } from '../_shared/deezer.ts'
import { createMusicBrainz } from '../_shared/musicbrainz.ts'
import { createMusicFacts } from '../_shared/facts.ts'
import { serve } from '../_shared/serve.ts'

const facts = createMusicFacts({ deezer: createDeezer(), musicbrainz: createMusicBrainz() })
serve((body, { uid, db }) => musicAction(body, { uid, db, facts }))

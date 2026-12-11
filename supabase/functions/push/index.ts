// Edge Function: notifications when someone sends you a song (Web Push). Needs no secrets: the VAPID key pair
// it signs with is made on first use and kept in the server_keys table. See ../_shared/push.ts.
import { pushAction } from '../_shared/push.ts'
import { serve } from '../_shared/serve.ts'

serve((body, { uid, db }) => pushAction(body, { uid, db }))

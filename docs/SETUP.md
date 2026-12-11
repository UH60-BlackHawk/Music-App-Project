# Setting up Spotify and the backend

Three free accounts power the real version of Aux:

- **Supabase** is the backend: a database and sign-in service, so classmates share one app instead of each having their own copy in their browser. Start here.
- **Spotify for Developers** powers searching all of Spotify for everyone, and Spotify sign-in for you and up to four testers.
- **Last.fm** was going to give everyone else automatic listening history, but since December 2026 Last.fm charges for API keys (Last.fm Pro), so it's **on hold** and Part C is optional. For You's new-song picks and genres use free public music data (Deezer and MusicBrainz) instead, with nothing to set up.

Each part takes about 10 minutes. Parts A and B can be done in either order; Part D needs A, B and C done. **Part F** puts Aux online at a web address classmates can open and add to their phone's home screen.

---

## Part A: Spotify

**Know the limits first.** As of Spotify's July 2026 developer update, a new Spotify app is in "Development Mode": **only 5 people can sign in with it**, you add them by hand, and **the app owner needs Spotify Premium**. Spotify only lifts that limit for established businesses with large audiences, so for now Spotify sign-in is for you and up to four testers. Everyone else will use Aux without connecting Spotify. Spotify's dashboard shows the current limits when you create the app.

1. Go to <https://developer.spotify.com/dashboard> and log in with your Spotify account.
2. Click **Create app** and fill in:
   - **App name:** Aux
   - **App description:** A music-sharing app for Nobles students
   - **Redirect URI:** `http://127.0.0.1:5173/` (type it exactly, then click **Add**)
   - **Which API/SDKs are you planning to use?** tick **Web API** and **Web Playback SDK**
3. Tick the terms box and click **Save**.
4. On your app's page, click **Settings**. Copy the **Client ID** (a long string of letters and numbers). Then click **View client secret** and copy that too, but keep it private: it only ever goes into Supabase in Part D, never into the app or our chat.
5. Click **User Management** and add yourself, plus up to four friends who want to test (their name and the email on their Spotify account).
6. Put the Client ID into the app. **Done:** it's in `.env.development` in the project (public settings the app reads when you press F5). Pull the latest code, then restart the app: press **Shift+F5**, then **F5**.
7. The app now opens at `http://127.0.0.1:5173/`. Your old demo was saved under `localhost`, so you'll sign in once more with the demo student. Then go to **Settings → Connected account → Connect** and log in to Spotify.

**If Connect Spotify doesn't stick:** Aux now says why, in a box on the Home screen and in Settings. If it says the account isn't on the allowed list, go to <https://developer.spotify.com/dashboard> → click the **Aux** app → **User Management** → **Add user**, and enter the name and the **email of the Spotify account you log in to Spotify with** (that can be different from your school email). Then press **Try again** in Aux's Settings. The app owner's Spotify account also needs an active **Premium** plan.

Public values like the Client ID can go in our chat, and I'll add them to `.env.development` for you. Never share the client secret: it goes only into Supabase (Part D).

---

## Part B: Supabase (the backend)

> **Status (done for you through the Supabase connector):** the project "Aux" exists; all four database files are applied (tables, security rules, sample songs, award season, predictions ballot, and the security hardening); the app's connection details are in `.env.live`; the two server functions are deployed. **What's left for you:** steps 5 and 6 below, the secret keys in Part D step 3, then sign in (step 8) using **Run Aux (live backend)** and tell me, and I'll make you the admin.

1. Go to <https://supabase.com>, click **Start your project**, and sign in with GitHub.
2. Click **New project**:
   - **Name:** aux
   - **Database password:** click **Generate a password** and save it in a password manager. Don't send it to anyone, including me.
   - **Region:** East US (closest to Dedham)
   - Click **Create new project** and wait a minute or two while it sets up.
3. Create the database. There are three files to run, **in order**, each in its own query:
   1. In the left sidebar, click **SQL Editor**, then **New query**.
   2. Open `supabase/migrations/0001_init.sql` from this project in VS Code, select everything (Cmd+A), copy it (Cmd+C), and paste it into the Supabase query box.
   3. Click **Run**. You should see "Success. No rows returned".
   4. Repeat with `0002_catalog.sql` (the sample songs) and then `0003_live.sql` (Last.fm support, charts and the starting award season).
4. Get the two connection details:
   1. Click **Project Settings** (the gear at the bottom of the sidebar), then **API Keys** (on some layouts it's under **Data API** or **API**).
   2. Copy the **Project URL** (looks like `https://abcdefgh.supabase.co`).
   3. Copy the **publishable** key (older projects call it the **anon public** key).
5. Tell Supabase where the app lives, so sign-in links come back to it:
   1. In the sidebar, click **Authentication**, then **URL Configuration**.
   2. Set **Site URL** to `http://127.0.0.1:5173/`.
   3. Under **Redirect URLs**, click **Add URL** and add `http://127.0.0.1:5173/`. Save.
6. Let your school email receive sign-in emails while testing. Supabase's built-in email only sends to members of your Supabase team, about 2 emails an hour:
   1. Click your organization name at the top left, then **Team**, then **Invite**.
   2. Invite your `@nobles.edu` address and accept the invite from that inbox.
   Before inviting other students, do **Part E** (sending sign-in emails to everyone).
7. Put the two values into the app: send them to me in our chat and I'll add them to `.env.development` (or add the lines `VITE_SUPABASE_URL=…` and `VITE_SUPABASE_ANON_KEY=…` to that file yourself). Pull, then restart the app (**Shift+F5**, then **F5**). The app now shows a real sign-in screen.
8. In VS Code's **Run and Debug** panel (the play button with a bug, left sidebar), choose **Run Aux (live backend)** from the dropdown at the top, then press **F5**. (**Run Aux** stays the demo with sample data.) Sign in with your `@nobles.edu` email and click the link in the email on the same computer. Aux opens signed in (the old tab follows along too). Or type the code from the email (once Part E is done).
9. Make yourself the admin. Back in Supabase, open **SQL Editor → New query**, paste this with your email filled in, and click **Run**:

   ```sql
   update profiles set is_admin = true where email = 'your.name@nobles.edu';
   ```

   Reload the app and the admin dashboard appears in Settings.
10. You can also send me the Project URL and the publishable key in our chat. Both are safe to share: they're designed to be public and ship inside the app, and the database's security rules protect the data. **Never share the `service_role` / secret key or the database password.**

Free Supabase projects pause after a week with no activity. If that happens, open the project in the dashboard and click **Restore**.

---

## Part C: Last.fm (on hold: skip this)

> Last.fm now requires a paid **Last.fm Pro** subscription (about $5/month) to create or use API keys. Aux no longer needs Last.fm for For You or genres, so skip this part unless you decide later to pay for Pro so students can link Last.fm for automatic listening history.

If you do turn it on later, students can link their own Last.fm account for automatic listening history.

1. Make a free Last.fm account at <https://www.last.fm/join> if you don't have one. (To test it yourself, also open Last.fm's **Settings → Applications** and connect your Spotify, so your plays appear there.)
2. Go to <https://www.last.fm/api/account/create> and fill in:
   - **Contact email:** your email
   - **Application name:** Aux
   - **Application description:** A music-sharing app for Nobles students
   - **Callback URL:** `http://127.0.0.1:5173/`
   - Leave the homepage blank. Click **Submit**.
3. Last.fm shows an **API key** and a **Shared secret**. Copy both.
   - The **API key** is public: send it to me in our chat and I'll add it to `.env.live` as `VITE_LASTFM_API_KEY`, and add it to Supabase as `LASTFM_API_KEY` (Part D step 3).
   - The **Shared secret** is private: it goes only into Supabase in Part D.
4. Save `.env` and restart the app (**Shift+F5**, then **F5**).

---

## Part D: Turn on search and Last.fm (the server functions)

> **Status:** both functions are already deployed for you, so skip steps 1 and 2. You only need step 3 (the secret keys). When I trigger it, Supabase asks you for each value in its dashboard, so the values never pass through our chat.

Searching all of Spotify and importing Last.fm plays run on Supabase, where the secret keys stay safe. This part uses VS Code's terminal once.

1. In VS Code, open the terminal: **Terminal → New Terminal**.
2. Run each of these lines, pressing Enter after each:

   ```bash
   npx supabase login
   ```

   (A browser window opens: approve it, then come back.)

   ```bash
   npx supabase link --project-ref YOUR_PROJECT_REF
   ```

   Your project ref is the part of your Project URL before `.supabase.co`: for `https://abcdefgh.supabase.co`, it's `abcdefgh`. If it asks for the database password, paste it from your password manager.

   ```bash
   npx supabase functions deploy spotify
   ```

   ```bash
   npx supabase functions deploy lastfm
   ```

3. Add the secret keys in the Supabase dashboard: **Edge Functions → Secrets** (in some layouts, **Project Settings → Edge Functions**). Add these, one at a time, with **Name** exactly as written:
   - `SPOTIFY_CLIENT_ID`: your Spotify Client ID
   - `SPOTIFY_CLIENT_SECRET`: your Spotify client secret
   - `LASTFM_API_KEY` and `LASTFM_SHARED_SECRET`: only if you turned Last.fm back on (Part C)
   Check them carefully: the **Name** must match exactly (all capitals, underscores), and the **Value** must have no spaces before or after. `SPOTIFY_CLIENT_ID` is `194dfd6ca1f440899ad72929dbf6ecbf`. For `SPOTIFY_CLIENT_SECRET`, copy it fresh from the Spotify dashboard (your app → **Settings** → **View client secret**). If you ever clicked **Rotate client secret** there, the old one stops working.
4. In the app, any song picker now shows **On Spotify** results under the usual list, and you can paste a Spotify song link into it. **Settings → Connected accounts → Last.fm → Connect** links Last.fm.

If song pickers say "Spotify search isn't working right now" (as an admin you'll also see a note about the secrets), Spotify is refusing these two secrets: re-enter them as above. No restart is needed; try a search again a minute later.

If you ever change code in `supabase/functions/`, run the two `deploy` lines again.

---

## Part E: Sending sign-in emails to everyone (custom SMTP)

> **Status: done** (custom SMTP and the code in the email).

Supabase's built-in email only reaches your Supabase team, about 2 emails an hour. To email every student, Supabase sends through a mailbox you provide ("SMTP"). The simplest free option without owning a website domain is a Gmail account just for Aux.

**1. Make a Gmail account for Aux** (about 5 minutes)

1. Go to <https://accounts.google.com/signup> and create an account, for example `aux.nobles.app@gmail.com` (any free name works). Students will see this address on their sign-in emails.
2. Turn on 2-Step Verification: <https://myaccount.google.com/security> → **2-Step Verification** → follow the steps. App passwords only exist once this is on.

**2. Create an app password** (a separate password just for Supabase)

1. Signed in as the Aux Gmail account, go to <https://myaccount.google.com/apppasswords>.
2. **App name:** Supabase. Click **Create**.
3. Google shows a 16-letter password once. Copy it (ignore the spaces). It's a secret: it goes only into Supabase in the next step, never into the app or our chat. If you lose it, delete it on that page and make a new one.

**3. Put it into Supabase**

1. In your Supabase project: **Authentication** → **Emails** → **SMTP Settings** (on some layouts: **Project Settings → Authentication → SMTP Settings**).
2. Turn on **Enable Custom SMTP** and fill in:
   - **Sender email:** your Aux Gmail address
   - **Sender name:** Aux
   - **Host:** `smtp.gmail.com`
   - **Port number:** `465`
   - **Minimum interval between emails:** leave the default
   - **Username:** your Aux Gmail address again
   - **Password:** the 16-letter app password (no spaces)
3. Click **Save**.
4. Raise the email limit: **Authentication** → **Rate Limits** → set **Rate limit for sending emails** to about `100` per hour → **Save**.

**4. Put the code in the email**

Some school email systems scan links in incoming mail and "click" them before you do, which uses up the sign-in link. A code avoids that, and Aux accepts either.

1. **Authentication** → **Emails** → **Templates**.
2. Open **Magic Link**. Set **Subject** to `Your Aux sign-in code` and replace the message body with:

   ```html
   <h2>Sign in to Aux</h2>
   <p>Your code is <strong style="font-size: 22px; letter-spacing: 3px;">{{ .Token }}</strong></p>
   <p>Or open this link on the same device: <a href="{{ .ConfirmationURL }}">Sign in to Aux</a></p>
   <p>If you didn't ask to sign in, you can ignore this email.</p>
   ```

3. Click **Save**. Then open **Confirm signup** (used the first time someone signs in), paste the same body with the subject `Welcome to Aux: your sign-in code`, and **Save**.

**5. Test it**

Sign in to Aux with your `@nobles.edu` address. The email should come from your Aux Gmail within a minute. If it isn't there, check spam or quarantine; if the school's filter holds it, ask the technology office to allow the Aux Gmail address. Then ask a friend to try theirs.

**If it lands in spam** (common at first: the sending account is brand new and the email contains a sign-in link):
- In your inbox, open it and click **Not spam** / **Not junk**, and add the sender address to your contacts. That teaches your own inbox, not other students'.
- If you're on **Brevo** with a Gmail sender address, that mismatch is the likely cause. Switch to sending through Gmail itself if you can get an app password.
- For the whole school, ask the technology office to allow (allowlist) the Aux sender address.
- The lasting fix is your own domain (below), with its sender records set up, so mail filters can verify it really comes from Aux.

When Aux grows, a more official option is to buy a domain (about $10 a year) and use a sending service like Resend, or to ask the school for an address. The steps above are the same, just with that service's details.

---

## Part F: Put Aux online (hosting)

Aux is hosted as a **website that installs like an app**: classmates open the address once, tap "Add to Home Screen", and from then on it opens from an icon, full screen, without the browser bar. It uses **Vercel** (free for personal, non-commercial projects), which rebuilds the site by itself every time new code is pushed to GitHub. No settings need typing into Vercel: the public values it needs are already in `.env.production` in the project.

I couldn't open Vercel's website from my side, so a button may be named slightly differently from what's written here. Look for the closest match.

**1. Make `aux-prototype` the main branch on GitHub** (skip this if I've told you I did it). Vercel puts the repository's main ("default") branch online, and all of Aux lives on `aux-prototype`.

1. Open <https://github.com/UH60-BlackHawk/Music-App-Project> and click **Settings** (the tab with a gear, top right of the repository).
2. The **General** page opens. Scroll to **Default branch**, click the button with two arrows next to `main`, pick **aux-prototype**, and click **Update**, then **I understand, update the default branch**.

**2. Create the site on Vercel** (done: Aux is at https://music-app-project-psl3.vercel.app/)

1. Go to <https://vercel.com/signup>. Choose **Hobby** (the free plan), type your name, and click **Continue with GitHub**. Allow access when GitHub asks.
2. Click **Add New…** (top right), then **Project**.
3. Under **Import Git Repository**, find **Music-App-Project** and click **Import**. If it isn't listed, click **Adjust GitHub App Permissions** (or **Configure GitHub App**), choose **Only select repositories**, add **Music-App-Project**, click **Save**, and go back.
4. On the **Configure Project** page:
   - **Project Name:** `aux-nobles` (this becomes the address, `aux-nobles.vercel.app`; if it's taken, Vercel suggests another, which is fine).
   - **Framework Preset** should say **Vite**. Leave **Build and Output Settings** and **Environment Variables** alone.
5. Click **Deploy**. After a minute or two you'll see a "Congratulations" screen. Click **Continue to Dashboard**.
6. Under **Domains**, copy the address (for example `https://aux-nobles.vercel.app`) and **send it to me in our chat**. It's public, so that's safe.

If the address shows a blank page or a "404", or updates don't appear, Vercel is building `main`. In the project, click **Settings**, then **Environments** in the list on the left, then **Production**. Under **Branch Tracking**, change the branch to `aux-prototype` and save (older layouts: **Settings → Git → Production Branch**). Then go to **Deployments**, click the **…** next to the newest one and choose **Promote to Production** or **Redeploy**. Only keep one Vercel project for Aux: if you imported it twice, delete the extra one (**Settings → General → Delete Project**, at the bottom).

**3. Tell Supabase about the new address** (so sign-in emails work there)

1. Open <https://supabase.com/dashboard>, click the **Aux** project, then **Authentication** in the sidebar, then **URL Configuration**.
2. Change **Site URL** to your address with a slash at the end, for Aux, `https://music-app-project-psl3.vercel.app/`. Click **Save**.
3. Under **Redirect URLs**, click **Add URL**, enter your address followed by `/**` (for Aux, `https://music-app-project-psl3.vercel.app/**`), and save. Keep the `http://127.0.0.1:5173/` entry: that's for running Aux from VS Code.

**4. Tell Spotify about the new address** (only needed for you and your Spotify testers)

1. Open <https://developer.spotify.com/dashboard>, click the **Aux** app, then **Settings**, then **Edit**.
2. Under **Redirect URIs**, type your address with a slash at the end, exactly, for Aux, `https://music-app-project-psl3.vercel.app/`, and click **Add**. Keep `http://127.0.0.1:5173/`.
3. Scroll down and click **Save**.

**5. Put it on your phone**

- **iPhone:** open the address in **Safari**, tap the **Share** button (square with an arrow), scroll down, tap **Add to Home Screen**, then **Add**.
- **Android:** open the address in **Chrome**, tap the **⋮** menu, then **Add to Home screen** or **Install app**.

On iPhone the home-screen app keeps its own sign-in, separate from Safari. So sign in **inside the app**, by typing the code from the email. Tapping the link in the email opens Safari instead, which signs in Safari, not the app.

**Notifications:** to get a notification when someone sends you a song, open Aux **from its home-screen icon** (iPhones only allow notifications there, not in a Safari tab), go to **Settings → Notifications**, turn on **Songs sent to you**, and tap **Allow** when your phone asks. There's nothing to set up on the server side. If you tapped **Don't Allow** by mistake: open the iPhone **Settings** app → **Notifications** → **Aux** → turn on **Allow Notifications**.

**Updates:** every time I push new code, Vercel rebuilds the site by itself within a couple of minutes. To get the new version on your phone, close Aux fully (swipe it away) and open it again.

The site signs in `@nobles.edu` addresses only, but anyone with the address can see the sign-in screen. Before sharing it beyond a few testers, see **Before real students use it** below.

---

## Before real students use it

Nobles includes students under 18, and some under 13. Before inviting classmates beyond a few testers, check with the school (for example, the technology office) that they're comfortable with a student-run app storing school email addresses and listening history. The backend is built to be careful (school emails only, privacy settings and blocking enforced by the database), but the school should know about it.

---

## For developers: testing

The security rules have an automated test suite that runs against a local Postgres:

```bash
DATABASE_URL=postgres://user:password@127.0.0.1:5432/aux_test npm run test:db
```

It wipes and rebuilds the schema in that database each run, so point it at an empty test database only.

The whole app can also be tested against that local database, with two pretend students, through a stand-in for Supabase (the "test bridge"). The steps are in CLAUDE.md under "Verifying changes".

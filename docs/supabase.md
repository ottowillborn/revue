# Accounts: Supabase setup

ReVue's sign-in and player stats use Supabase (auth + Postgres). Without a
project configured the app works as before and the account UI stays hidden.

## 1. Create the project

1. Create a project at supabase.com (free tier is fine).
2. **SQL Editor → New query**: paste `supabase/migrations/0001_accounts.sql`
   and run it. It creates `profiles` and `game_stats` with row level security,
   so each user can read and write only their own rows.

## 2. Google sign-in

Sign-in is Google only (Supabase's built-in email sender allows just a few
emails an hour, so magic links aren't practical without your own SMTP).

**Supabase**: Authentication → Sign In / Providers → **Google**. Turn it on and
copy the **Callback URL** it shows, e.g.
`https://<project-ref>.supabase.co/auth/v1/callback`. Leave the page open.

**Google Cloud Console** (console.cloud.google.com):

1. Create a project (or pick one).
2. **Google Auth Platform → Branding** (older consoles: APIs & Services →
   OAuth consent screen): app name "ReVue", your support email. Audience:
   **External**. Scopes: the defaults (`email`, `profile`, `openid`) only.
3. **Audience**: while the app is in *Testing*, only listed test users can
   sign in: add your Google account. **Publish app** to let anyone in (no
   Google review is needed for those basic scopes).
4. **Clients → Create client** (older: Credentials → Create credentials →
   OAuth client ID): type **Web application**.
   - Authorized JavaScript origins: `https://revue-kappa.vercel.app`
   - Authorized redirect URIs: the Supabase **Callback URL** from above.
5. Copy the **Client ID** and **Client secret** into Supabase's Google
   provider page and **Save**. The secret stays in Supabase, never in this repo.

**Supabase → Authentication → URL Configuration** (where Supabase may send
the browser back to after Google):

- Site URL: `https://revue-kappa.vercel.app`
- Redirect URLs, add:
  - `https://revue-kappa.vercel.app/**`
  - `https://*-otto-5823.vercel.app/**` (Vercel previews)
  - `http://localhost:5173/**` (local dev)

## 3. Keys

**Project Settings → API**: copy the Project URL and the anon / publishable
key. Both are public by design (they ship in the browser bundle; RLS protects
the data). Never use the `service_role` / secret key in this app.

- **Vercel**: Project → Settings → Environment Variables, add
  `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for Production and Preview,
  then redeploy. The release workflow's `vercel pull` picks them up.
- **Local**: copy `.env.example` to `.env.local` and fill it in.

## How stats are collected

After signing in and linking a Chess.com username, ReVue lists that player's
recent games, runs its quick pass (depth 12) on each in the browser, and saves
one `game_stats` row per game: accuracy, label counts, errors by phase, and
the opening from Chess.com's PGN. Rows build up across visits; the stats page
reads them back.

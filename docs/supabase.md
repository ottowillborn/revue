# Accounts: Supabase setup

ReVue's sign-in and player stats use Supabase (auth + Postgres). Without a
project configured the app works as before and the account UI stays hidden.

## 1. Create the project

1. Create a project at supabase.com (free tier is fine).
2. **SQL Editor → New query**: paste `supabase/migrations/0001_accounts.sql`
   and run it. It creates `profiles` and `game_stats` with row level security,
   so each user can read and write only their own rows.

## 2. Auth settings

**Authentication → Sign In / Providers → Email**: enabled, with "Confirm
email" on (the magic link is the confirmation).

**Authentication → URL Configuration**:

- Site URL: `https://revue-kappa.vercel.app`
- Redirect URLs, add:
  - `https://revue-kappa.vercel.app/**`
  - `https://*-otto-5823.vercel.app/**` (Vercel previews)
  - `http://localhost:5173/**` (local dev)

The built-in email sender is rate-limited (a few emails an hour) and meant for
testing. For real use, set up custom SMTP under **Authentication → Emails**.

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

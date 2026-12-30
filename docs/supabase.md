# Accounts: Supabase setup

ReVue's sign-in and player stats use Supabase (auth + Postgres). Without a
project configured the app works as before and the account UI stays hidden.

## 1. Create the project

1. Create a project at supabase.com (free tier is fine).
2. **SQL Editor → New query**: paste `supabase/migrations/0001_accounts.sql`
   and run it. It creates `profiles` and `game_stats` with row level security,
   so each user can read and write only their own rows.
3. **SQL Editor → New query** again: paste
   `supabase/migrations/0002_stats_detail.sql` and run it. It adds nullable
   detail columns to `game_stats` (clock use, accuracy per phase, blunder move
   numbers). Existing projects run just this step; older rows keep working and
   are re-saved with the new fields when their game is next listed.
4. **SQL Editor → New query** again: paste
   `supabase/migrations/0003_ladder.sql` and run it. It creates
   `ladder_results` (one final row per finished ladder puzzle), private to
   each user. Until it is run, the Ladder page says it couldn't load.

## 2. Auth settings

Sign-in is email + password, with no emails sent (Supabase's built-in mailer
allows only a few an hour).

**Authentication → Sign In / Providers → Email**: enabled, and turn **Confirm
email off**, then Save. Sign-up then signs the user in at once. (With it on,
each sign-up sends a confirmation email and hits the rate limit.)

Optional: on the same page, raise **Minimum password length** to 8 to match
the app's sign-up form.

There is no password reset yet: it needs email. Until custom SMTP is set up
(Authentication → Emails), reset a password by deleting the user under
Authentication → Users and signing up again (their stats rows go with them).

**Authentication → URL Configuration**: Site URL
`https://revue-kappa.vercel.app`.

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
one `game_stats` row per game: accuracy, label counts, errors by phase, the
opening from Chess.com's PGN, and (since `0002`) accuracy per phase, blunder
move numbers and clock use from the PGN's `[%clk]` comments. `stats_version`
records which summary wrote a row; rows from an older one are summarized and
saved again when their game is in the list. Rows build up across visits; the stats page
reads them back.

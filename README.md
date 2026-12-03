# My money

A private, single-page tracker for credit and debit cards, bank accounts, loans and investments, backed by your own Supabase database.

- Net worth, asset allocation and amounts owed at a glance
- Upcoming card and loan due dates with "mark paid"
- Credit utilisation per card
- Investment gain/loss
- Backup and restore as JSON text
- Email + password sign-in; each login sees only its own data (Row Level Security)

It stores only the last 4 digits of any card or account and refuses anything that looks like a full number. Never store CVVs, PINs or passwords.

## Setup

1. **Create a Supabase project** at <https://supabase.com> (free tier is fine).
2. **Create the table:** in the Supabase dashboard open *SQL Editor*, paste the contents of [`supabase/schema.sql`](supabase/schema.sql) and click *Run*.
3. **Add your keys:** in *Project Settings > API Keys* copy the **Project URL** and the **anon / publishable** key into [`config.js`](config.js).
   Both are designed to be public. **Never** use the `service_role` / secret key in this app.
4. **Set the site URL:** in *Authentication > URL Configuration*, set *Site URL* to wherever you host the app, so confirmation emails link back to it.
5. **Host it:** this is a static site (no build step). Any static host works, for example Netlify, Cloudflare Pages or Vercel, connected to this repo. You can also open `index.html` locally while testing.

If `config.js` is left empty, the app falls back to saving data in the browser's localStorage.

## Moving existing data in

If you already have data in another copy of the app, use *Copy backup* there and *Restore* here after signing in.

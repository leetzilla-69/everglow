# Everglow

Gifts that wait for the day. Make a 3D space, share the link, and friends leave wrapped messages that nobody can open early.

**Live:** https://leetzilla-69.github.io/everglow/

React, TypeScript, Vite, Tailwind CSS, Motion, React Three Fiber, Supabase, GitHub Pages. Everything runs on free tiers.

## How the lock works

The site is static files, so nothing in the browser is trusted. The rules live in `supabase/migrations`:

- Messages sit alone in `gift_secrets`. One Row Level Security policy releases a row only if the reader owns the space, the opening time has passed **by the database's clock**, and the gift has been opened.
- Browsers can't insert or update any table. Every write goes through a checked database function.
- Once a gift is left, a trigger stops the opening date moving earlier.
- Photos are in a private bucket under the same rule.
- Limits: signed single-use tickets, per-visitor and per-address limits, duplicate detection, and a hidden field for bots.

Whoever administers the Supabase project can technically read its database. "One gift per visitor" relies on a label in the visitor's browser, backed by address limits, so a determined person could get around it.

## Run it locally

Needs Node 20.19+ and Docker.

```sh
npm install
npx supabase start              # prints a local URL and publishable key
cp .env.example .env.local      # paste them in
npm run dev
```

## Test

```sh
export TEST_SUPABASE_KEY=<local publishable key>
export VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_KEY=$TEST_SUPABASE_KEY
npx playwright install chromium
npm run build && npm test
```

`security.spec.ts` attacks the lock directly. `journey.spec.ts` drives the whole app in a phone-sized browser.

## Deploy

Every push to `main` deploys through `.github/workflows/deploy.yml`. Settings > Pages > Source must be **GitHub Actions**.

To use another Supabase project: `npx supabase link`, `npx supabase db push`, then set the repository variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY`. Both are public values. Never use the secret key.

## Supabase settings

| Setting | Where | Why |
| --- | --- | --- |
| Confirm email: off | Authentication > Providers > Email | The free built-in email only reaches your own team |
| Site URL and redirect `https://leetzilla-69.github.io/everglow/**` | Authentication > URL Configuration | Needed for Google sign-in and email links |
| Google (optional) | Authentication > Providers > Google | The button appears by itself once it's on |
| Own SMTP (optional) | Authentication > Emails | Then set the variable `VITE_EMAIL_ENABLED=true` to show "Forgot password" |

Free Supabase projects pause after about a week without use. Open the dashboard and press Restore; nothing is lost.

## Administration

Admins get **Manage the site** on their Account page (`/admin/`): switch occasions on and off, set how long texts can be, edit the privacy page, remove spaces, block people, and see a history. It never shows messages, sender names or pictures. There is no way to become an admin from the site; add one in the Supabase SQL editor:

```sql
insert into private.admins(user_id) select id from auth.users where email = 'someone@example.com';
```

## Layout

```
src/pages        one file per screen
src/components   scene/ (3D) and ui/
src/hooks        auth, server clock, layout
src/lib          API client, designs, occasions, sound, cards, PDF
supabase         schema, policies, functions
scripts          per-route pages for GitHub Pages, local preview server
tests            security and browser tests
```

See [TROUBLESHOOTING.md](TROUBLESHOOTING.md) for problems met and how they were solved.

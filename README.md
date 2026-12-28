# PreOrderFood

Book a table and order your food for the time you will arrive. The kitchen cooks to that time, so the food is ready when you sit
down, and you can message the restaurant if anything changes. Restaurants sign themselves up and go live once an admin accepts them.

This is a **demonstration** for eating in, not takeaway. The sample restaurants are fictional, the 30% advance is simulated, and nothing is deployed.

## Run it

You need Node.js 22.12 or newer. You do not need Docker or an installed MongoDB: the second step downloads the official server once.

```
npm ci
npm run setup      # writes .env with random local passwords
npm run db         # starts MongoDB; leave this terminal open
```

In a second terminal:

```
npm run db:seed
npm run build
npm start
```

Open <http://localhost:4000>.

| Demo account | What it shows |
|---|---|
| `customer@demo.example` | Booking, live progress, chat, changing the time |
| `owner@demo.example` | Two restaurants: bookings, menu, timings, holidays, visibility |
| `newowner@demo.example` | A restaurant that is still waiting for approval |
| `admin@demo.example` | Requests, restaurants, bookings, accounts, emails, activity |

All use the `DEMO_PASSWORD` value in your `.env`. To see both sides of a booking, sign in as the owner in a private window.

## Send real email

Without a mail account, emails are kept under **Admin > Emails** and not sent. To send them, edit `.env` yourself and restart the app:

| Setting | Value |
|---|---|
| `SMTP_URL` | Your mail account. For Gmail, turn on 2-step verification, create an **app password**, and use `smtps://you%40gmail.com:app-password@smtp.gmail.com` |
| `MAIL_FROM` | The address emails come from, usually the same account |
| `ADMIN_EMAIL` | Where new restaurant sign-ups are sent |

`.env` is ignored by git. Never put these values in any other file. Demo accounts use addresses that cannot receive mail.

## Everyday commands

| Command | Does |
|---|---|
| `npm run dev:api` and `npm run dev:web` | Development with live reload, at <http://localhost:5173> (run both) |
| `npm test` | Server tests on a throwaway MongoDB, then interface unit tests |
| `npm run build` then `npm run test:e2e` | Browser tests in your installed Chrome, on port 4100 with their own database |
| `npm run lint`, `npm run typecheck` | Static checks |
| `npm run db:seed` | Adds missing demo data. Safe to repeat |
| `npm run db:reset` | **Empties** the local database and seeds it again. Refuses any database that is not local, and stops first if you have registered accounts of your own |

No Chrome? Run `npx playwright install chromium` and set `PW_CHANNEL=chromium`.

## When something goes wrong

| Symptom | Cause and fix |
|---|---|
| `No .env found` or `Invalid environment configuration` | Run `npm run setup`. The message names the setting at fault, never its value |
| `MongoDB is not reachable; retrying` | `npm run db` is not running. The server tries for about 40 seconds, then exits |
| The app says it is briefly unavailable | MongoDB stopped while the app was running. Start `npm run db`; the app reconnects without a restart |
| `EADDRINUSE` | Something else uses port 4000. Change `PORT` and add the new address to `APP_ORIGINS` in `.env` |
| `This request did not come from the app` | You opened an address missing from `APP_ORIGINS`. `127.0.0.1` and `localhost` count as different |
| `Too many attempts` | Rate limit. Wait 15 minutes. The counters are in the database, so a restart does not clear them |
| Sign-in fails after editing `.env` | The database keeps the password it was seeded with. Run `npm run db:reset` |
| Old bookings still show as current | Nobody finished them in the dashboard. Finish them there or run `npm run db:reset` |
| An email says "Not delivered" | Check `SMTP_URL`, restart, then press **Send again** under Admin > Emails. The server log gives the reason |

**Logs.** The server writes to its own terminal, one line per request with a request id; error replies carry the same id.
MongoDB writes to `.data/mongod.log`. **Health:** `/api/health/live` says the process is up and `/api/health/ready` says the database answers.
**Restart** either process with Ctrl+C and the same command; data stays in `.data/`.

The earlier takeaway version kept its data in a database called `preorderfood_v2`. It is still in `.data/`, unused and untouched.

## Documents

- [Audit of the original](docs/AUDIT.md)
- [Product specification](docs/PRODUCT_SPEC.md)
- [Architecture, data model and API](docs/ARCHITECTURE.md)
- [What changed and why](docs/CHANGES.md)
- [Test results and release readiness](docs/RELEASE_READINESS.md)
- [Deployment plan](docs/DEPLOYMENT.md) (not carried out)

# PreOrderFood

Order from a local kitchen, choose the quarter-hour you will arrive, and collect without queueing.
Customers order and track; kitchens accept, prepare and hand over; an admin runs the list of kitchens.

This is a **demonstration**. Kitchens and accounts are fictional, the 30% deposit is simulated, and nothing is deployed.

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
| `customer@demo.example` | Ordering, tracking, cancelling |
| `staff@demo.example` | The orders desk for two kitchens |
| `admin@demo.example` | Kitchens, staff and the activity log |

All three use the `DEMO_PASSWORD` value in your `.env`. To see both sides of an order, sign in as staff in a private window.

## Everyday commands

| Command | Does |
|---|---|
| `npm run dev:api` and `npm run dev:web` | Development with live reload, at <http://localhost:5173> (run both) |
| `npm test` | Server tests on a throwaway MongoDB, then interface unit tests |
| `npm run build` then `npm run test:e2e` | Browser tests in your installed Chrome, on port 4100 with their own database |
| `npm run lint`, `npm run typecheck` | Static checks |
| `npm run db:seed` | Adds missing demo data. Safe to repeat |
| `npm run db:reset` | **Empties** the local database and seeds it again. Refuses any database that is not local |

No Chrome? Run `npx playwright install chromium` and set `PW_CHANNEL=chromium`.

## When something goes wrong

| Symptom | Cause and fix |
|---|---|
| `No .env found` or `Invalid environment configuration` | Run `npm run setup`. The message names the setting at fault, never its value |
| `MongoDB is not reachable; retrying` | `npm run db` is not running. The server tries for about 40 seconds, then exits |
| The app says it is briefly unavailable | MongoDB stopped while the app was running. Start `npm run db`; the app reconnects without a restart |
| `EADDRINUSE` | Something else uses port 4000. Change `PORT` and add the new address to `APP_ORIGINS` in `.env` |
| `This request did not come from the app` | You opened an address missing from `APP_ORIGINS`. `127.0.0.1` and `localhost` count as different |
| `Too many attempts` | Rate limit. Wait 15 minutes or restart the server, which clears the counters |
| Sign-in fails after editing `.env` | The database keeps the password it was seeded with. Run `npm run db:reset` |
| Old orders still show as current | Nobody finished them on the orders desk. Finish them there or run `npm run db:reset` |

**Logs.** The server writes to its own terminal, one line per request with a request id; error replies carry the same id.
MongoDB writes to `.data/mongod.log`. **Health:** `/api/health/live` says the process is up and `/api/health/ready` says the database answers.
**Restart** either process with Ctrl+C and the same command; data stays in `.data/`.

## Documents

- [Audit of the original](docs/AUDIT.md)
- [Product specification](docs/PRODUCT_SPEC.md)
- [Architecture, data model and API](docs/ARCHITECTURE.md)
- [What changed and why](docs/CHANGES.md)
- [Test results and release readiness](docs/RELEASE_READINESS.md)
- [Deployment plan](docs/DEPLOYMENT.md) (not carried out)

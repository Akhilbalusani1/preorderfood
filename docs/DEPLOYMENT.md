# Deployment plan

**Status: not carried out.** Nothing has been deployed, pushed or configured on any host. Work starts only when the owner replies
**PROCEED TO DEPLOY**.

## Shape

One Node web service that serves both the interface and the API, plus one MongoDB Atlas cluster in a nearby region (Mumbai suits the audience).
Any host that runs a long-lived Node process works. A static or purely serverless host is a poor fit: rate limits and live updates live in process memory
and the database pool expects a process that stays up.

## Decisions for the owner

1. Which host and which Atlas account. Check current prices and free-tier limits at the time; they change, and none were verified here.
2. The public address.
3. Whether the public site carries the fictional demo data.
4. Who the first administrator is.

## Before anything is pushed

The repository gives no sign of an attached host, but one could be connected from the host's side.
Check the host dashboards and the repository's GitHub settings first: pushing a branch can start a preview deployment.

## Settings

| Setting | Value |
|---|---|
| Build | `npm ci --include=dev && npm run build` |
| Start | `npm start` |
| Health check | `/api/health/ready` |
| `NODE_ENV` | `production` |
| `APP_ORIGINS` | The exact public address, `https` only. The server refuses to start otherwise |
| `TRUST_PROXY_HOPS` | Number of proxies in front, usually `1`. Too high lets callers dodge rate limits; too low makes all visitors share one |
| `MONGODB_URI`, `MONGODB_DB` | From Atlas, entered in the host's secret store by the owner |
| `PUBLIC_URL` | The public address, used for links in emails |
| `SMTP_URL`, `MAIL_FROM`, `ADMIN_EMAIL` | The mail account and where sign-ups go. Secrets, entered by the owner |
| `PORT` | Usually supplied by the host |

Atlas database user: `readWrite` plus the `collMod` action on this one database, because the server refreshes validators when it starts.
Limit network access to the host's outgoing addresses where the host publishes them.

## Steps

1. Create the cluster and database user. Turn on backups if the plan has them.
2. Create the service from `rebuild/v2` with automatic deployment **off**.
3. Enter the settings, deploy once, wait for `/api/health/ready` to return 200. Collections and indexes are created on start.
4. If demo data is wanted, run `npm run db:seed` once with a new, strong `DEMO_PASSWORD`. This creates an **admin** account with that password,
   so do not publish it.
5. Without demo data, register normally, then set that one account's `role` to `admin` in Atlas. No sign-up path can create an admin.
6. Check: HTTPS, sign-in, a restaurant sign-up with its email, one booking from request to finished with live updates and chat, one cancellation, a second address refused, and the logs.
7. Merge to `main` only after that passes.

## Going back

The service holds no state. Redeploy the previous build. Validators are refreshed by whichever version starts, so take a database backup
before any release that changes the schema. The original code is on `main`, but it uses a different database and cannot read this one.

The proxy in front must not buffer `/api/v1/live`, which is a long-lived event stream.

## Needed before real customers

- A payment provider behind the existing `DepositGateway` boundary, including webhooks, refunds and reconciliation. Today no money moves.
- Verified email addresses, password recovery, and SMS or push notices for people without the page open.
- A way to check that a restaurant is genuine beyond reading its details.
- Error alerting and uptime checks.
- A shared store for rate limits and live updates if more than one instance runs.
- Tax treatment, food-licence display, privacy notice and terms, reviewed by someone qualified.
- A load test on the chosen host. Local timings do not predict it.

# Deployment plan: Vercel and MongoDB Atlas

**Status: live since 28 December 2026** at https://preorderfood-phi.vercel.app, after the owner replied **PROCEED TO DEPLOY**.
Checked there: database connection, refusals while signed out or from another website, security headers, sign-up, sign-in and the admin pages.
Still to check there: a restaurant sign-up and approval, one booking with chat, a cancellation and a photo upload.

## Shape

Vercel serves the interface and photos from its network and runs the API as one function in Mumbai (`bom1`). MongoDB Atlas holds the data.
`vercel.json` describes all of it: build commands, addresses, security headers. The same code still runs as one ordinary server with `npm start`,
so another host remains possible.

## What the owner does

1. **Atlas:** create a cluster, in Mumbai if offered. Create a database user with the `readWrite` and `dbAdmin` roles on the database
   `preorderfood` only. Under network access, allow `0.0.0.0/0`: Vercel's outgoing addresses change, so the long random password is what protects it.
2. **Vercel, project settings, environment variables, Production only:**

| Setting | Value |
|---|---|
| `MONGODB_URI` | The connection string from Atlas |
| `MONGODB_DB` | `preorderfood` |
| `SMTP_URL`, `MAIL_FROM`, `ADMIN_EMAIL` | Optional. The mail account and where sign-ups go |
| `APP_ORIGINS`, `PUBLIC_URL` | Only with your own domain: its exact `https://` address. Vercel's addresses are recognised by themselves |

   Mark `MONGODB_URI` and `SMTP_URL` as sensitive. Never send them in chat or put them in a file in this repository.
3. **First admin:** register normally on the live site. Then, in Atlas under Browse Collections, open `users` and change that account's `role`
   from `customer` to `admin`. No form can make an admin.

## Steps

1. Push `rebuild/v2`. `main` is not changed.
2. Create a new Vercel project from the repository. Do not touch other projects. Vercel treats `main` as the production branch, so until
   `rebuild/v2` is merged, start each production deployment by hand from `rebuild/v2`.
3. Enter the settings, deploy, and wait for `/api/health/ready` to answer 200. Collections and indexes are created by themselves.
4. Check: secure cookie, sign-up of a restaurant and its email, approval, one booking from request to finished with chat between two browsers,
   a photo upload, one cancellation, a second address refused, and the function logs.
5. Merge to `main` only after that passes. From then on, each push to `main` publishes.

Do not run the demo seed on the live database: it creates an admin with a known email address.

## Changing the live site later

Change and test locally, push, and Vercel builds a preview address first. Previews have no database settings, so they cannot touch live data;
they show the interface only. Vercel keeps earlier versions, and one click brings one back. Back up the database before a change to stored data.

## Limits of the free plan

From Vercel's documentation, read on 28 December 2026: 1 million function calls, 4 hours of active processor time and 360 GB-hours of memory a month.
Beyond that a free account's sites can be paused until support is contacted. A dashboard open and visible for 10 hours every day makes about 180,000 calls a
month, so the free plan suits a trial with a few restaurants, not a business. Check Vercel's terms on commercial use before taking real restaurants.

## Needed before real customers

- A payment provider behind the existing `DepositGateway` boundary, including webhooks, refunds and reconciliation. Today no money moves.
- Verified email addresses, password recovery, and SMS or push notices for people without the page open.
- A way to check that a restaurant is genuine beyond reading its details.
- Error alerting, uptime checks and database backups.
- Tax treatment, food-licence display, privacy notice and terms, reviewed by someone qualified.
- A load test on the host. Local timings do not predict it.

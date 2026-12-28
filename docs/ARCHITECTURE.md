# Architecture

```
 Browser
   │  same origin, HttpOnly session cookie
   ▼
 Express 5 (Node 22) ── serves the built React app and /api/v1
   │   routes → services → repositories
   ▼
 MongoDB replica set (preorderfood_v2)
```

In development Vite serves the interface on :5173 and proxies `/api` to Express on :4000, so the browser still sees one origin.

## Layout

| Path | Responsibility |
|---|---|
| `shared/src` | Request schemas, response types, money and order-state rules used by both sides |
| `server/src/http` | Express app, middleware, routes. Thin: parse, authorise, call a service, respond |
| `server/src/services` | Business rules and transactions |
| `server/src/db` | Connection, collection types, validators, indexes |
| `server/src/payments` | `DepositGateway` boundary with the only implementation, a simulator |
| `web/src/api` | Fetch client and query hooks. Components never call `fetch` |
| `web/src/pages`, `components` | Presentation |

## Decisions

**TypeScript end to end, replacing FastAPI and Create React App.** The persistence layer, authentication and every route had
to be replaced anyway: only about 600 lines of Python existed and order placement had never worked. One language lets the
validation schemas, money rules and state machine be shared rather than written twice, and leaves one toolchain to install.
Keeping FastAPI with PyMongo was viable; it lost because of the duplicated contract. Next.js was rejected because the app needs a
long-lived API with transactions and does not need server rendering. Microservices, queues and Redis solve problems this does not have.

**Vite instead of Create React App.** CRA is deprecated and accounted for most of the 74 audit findings.

**Official MongoDB driver instead of Mongoose.** Correctness here depends on conditional updates and transactions, which the driver
expresses directly. Zod validates requests and MongoDB `$jsonSchema` validators guard the stored shape.

**Server-side sessions instead of JWTs.** A random 256-bit token sits in an HttpOnly cookie and only its SHA-256 hash is stored.
Signing out, changing a password or changing a role takes effect at once.

**The cart stays in the browser.** It holds only item ids and quantities plus display text, survives refresh and sign-in, and is
re-priced by the server. A `carts` collection would add writes without adding correctness.

**One time zone.** The product is India-only, so slots use a fixed UTC+05:30 offset. Supporting other countries means
storing a zone per kitchen and handling daylight saving in `slots.ts`.

## Data model

| Collection | Holds | Indexes beyond `_id` |
|---|---|---|
| `users` | Name, unique email, phone, Argon2id hash, role, `restaurantIds` for staff | `email` unique; `restaurantIds` |
| `sessions` | Hashed token as `_id`, user, expiry | `userId`; TTL on `expiresAt` |
| `restaurants` | Profile, seven days of hours, lead time, capacity, tax rate, flags | `slug` unique; `active, name` |
| `menu_items` | Kitchen reference, section, price in paise, availability, portions left | `restaurantId, archived, section, name` |
| `pickup_slots` | One counter per kitchen and start time | TTL 7 days after `startsAt` |
| `orders` | Customer and kitchen snapshots, embedded line snapshots, bill, status and history | `number` unique; `customerId, idempotencyKey` unique; `customerId, createdAt`; `restaurantId, pickupAt`; `restaurantId, status, pickupAt` |
| `audit_events` | Who changed what in kitchens, menus, staff and orders | `at` |

Menu items are separate from kitchens because they are updated individually and need atomic stock changes. Order lines are
embedded because they are an immutable receipt: later menu edits cannot alter them. Items are archived, never deleted.

### Placing an order

One transaction: take a place in the slot (`booked < capacity`), take portions (`stock >= quantity`, still available),
insert the order. If any condition fails everything rolls back. Two customers after the last portion therefore cannot both win,
and the unique `customerId + idempotencyKey` index stops double submission even when requests race.

## API

All under `/api/v1`. Success is `{ "data": …, "meta"?: { page, pageSize, total } }`.
Failure is `{ "error": { code, message, fields?, requestId } }`.

| Area | Endpoints |
|---|---|
| Health (outside `/v1`) | `GET /api/health/live`, `GET /api/health/ready` |
| Auth | `POST /auth/register`, `/auth/login`, `/auth/logout`, `/auth/password`; `GET`, `PATCH /auth/me` |
| Browse | `GET /restaurants`, `/restaurants/:slug`, `/restaurants/:slug/slots?date=` |
| Orders | `POST /orders/quote`, `POST /orders` (needs `Idempotency-Key`), `GET /orders`, `GET /orders/:id`, `POST /orders/:id/cancel` |
| Staff | under `/staff/restaurants`: `GET /`, `GET`, `PATCH /:rid`, `GET /:rid/orders`, `POST /:rid/orders/:id/status`, `GET`, `POST /:rid/menu`, `PATCH`, `DELETE /:rid/menu/:itemId` |
| Admin | `GET`, `POST /admin/restaurants`, `PATCH /admin/restaurants/:rid`, `GET`, `POST /admin/restaurants/:rid/staff`, `DELETE /admin/restaurants/:rid/staff/:userId`, `GET /admin/activity` |

Status codes: 400 malformed, 401 not signed in, 403 not allowed, 404 not found (also used for other people's orders so their
existence is not revealed), 409 conflict with current state, 422 failed validation, 429 rate limited, 503 database unavailable.

## Security model

- Passwords: Argon2id, 19 MiB, 2 passes. Unknown emails still cost one hash, so timing does not reveal accounts.
- Cookie: HttpOnly, SameSite=Lax, Secure and `__Host-` prefixed in production. No token is readable by scripts.
- CSRF: every state-changing request must carry an allowed `Origin` and a JSON body. No CORS headers are sent at all, so other sites cannot read responses.
- Authorisation: role from the database on each request, plus a per-kitchen check for staff and an owner filter for customers.
- Input: strict Zod schemas reject unknown fields, which blocks mass assignment. Identifiers are parsed before use, which blocks operator injection.
- Limits: 32 KB bodies, 10-second database operations, global and sign-in rate limits. Helmet headers with a strict content security policy.
- Logs: JSON with request ids. Cookies, passwords and bodies are never logged.

Rate-limit counters live in process memory, so they are correct for one instance. Running several needs a shared store.

## Deployment topology

One Node web service serving both the interface and API, and one MongoDB Atlas replica set. See [DEPLOYMENT.md](DEPLOYMENT.md). Nothing is deployed.

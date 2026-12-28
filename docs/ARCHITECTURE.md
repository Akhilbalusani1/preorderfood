# Architecture

```
 Browser (React 19)
   │  same origin, HttpOnly session cookie; short questions for live updates
   ▼
 Node.js 22 + Express 5 ── serves the built interface, photos and /api/v1 ──▶ mail server (optional)
   │   routes → services → collections
   ▼
 MongoDB replica set (preorderfood_dinein)
```

In development Vite serves the interface on :5173 and passes `/api` to Express on :4000, so the browser still sees one origin.

## Layout

| Path | Responsibility |
|---|---|
| `shared/src` | Request schemas, response types, money and booking rules used by both sides |
| `server/src/http` | Express app, middleware, routes. Thin: parse, authorise, call a service, respond |
| `server/src/services` | Business rules and transactions. `seats.ts` holds and frees seats, `slots.ts` decides which times exist |
| `server/src/main.ts`, `server/src/vercel.ts` | Start the same app as one long-running server, or as a Vercel function (`api/index.js`) |
| `server/src/mail` | Stores each email, then delivers it when a mail account is set |
| `server/src/db` | Connection, collection types, validators, indexes |
| `server/src/payments` | `DepositGateway` boundary; the only implementation is a simulator |
| `web/src/api` | Fetch client, query hooks and live updates. Components never call `fetch` |
| `web/src/pages`, `components` | Interface. `Convergence.tsx` draws the guest and the kitchen meeting at the table |

## Decisions

**Node.js and TypeScript on both sides.** Validation, money and booking rules are written once in `shared`.

**MongoDB driver, not Mongoose.** Correctness here depends on conditional updates and transactions, which the driver expresses directly.

**Seats are counted in quarter-hours.** A booking adds its party to each of the six blocks its 90 minutes cover, only where
`taken + party <= seats`. One full block rolls the whole booking back, so two parties cannot win the last seats.

**Short questions, not an open connection.** Signed-in pages ask "anything new for me?" every 2.5 seconds with a conversation on screen,
every 6 seconds otherwise and every 30 in a hidden tab. An answer says what changed, never the content, so the browser fetches it again under
the usual access checks. An open connection would be about two seconds faster, but Vercel charges for the whole time one is open, and one
dashboard left open would use up the free allowance in about a week. Events go through the database, so any copy of the server can answer.

**Email is stored first, sent after.** A slow or broken mail server cannot fail a sign-up, and the admin can see and resend what was not delivered.

**Uploaded photos live in MongoDB**, shrunk in the browser first. That keeps one thing to back up. Many restaurants would justify object storage.

**Motion for animation, plain CSS for style.** Page changes use the browser's own view transitions. Everything is still for people who ask for reduced motion.

**One time zone.** India only, so a fixed UTC+05:30 offset is exact.

## Data model

| Collection | Holds | Indexes beyond `_id` |
|---|---|---|
| `users` | Name, email, phone, Argon2id hash, role, `restaurantIds`, blocked | `email` unique; `restaurantIds`; `createdAt` |
| `sessions` | Hashed token as `_id`, user, expiry | `userId`; removed at `expiresAt` |
| `restaurants` | Details, review status and note, visible, hours, holidays, seats, cooking time, tax | `slug` unique; `status, visible, name` |
| `menu_items` | Restaurant, section, price in paise, photo, availability, portions left | `restaurantId, archived, section, name` |
| `seat_blocks` | Seats taken per restaurant and quarter-hour | removed 7 days after `startsAt` |
| `bookings` | Guest and restaurant snapshots, party, arrival, cooking time, lines, bill, status, history, requested time | `number` unique; `guestId, idempotencyKey` unique; `guestId, arrivalAt`; `restaurantId, arrivalAt`; `restaurantId, status, arrivalAt`; `arrivalAt` |
| `messages` | Booking, sender, text, time | `bookingId, at` |
| `photos` | Uploaded images | `restaurantId` |
| `emails` | Every email and whether it was sent | `at` |
| `audit_events` | Who changed what | `at` |
| `live_events` | What changed and who should hear | removed an hour after `at` |
| `rate_limits` | Attempts per limit, under a fingerprint of the address or email | removed at `resetAt` |
| `schema_versions` | Which validators and indexes are in place, so a start can skip them | |

Booking lines are copies, so later menu edits cannot alter a receipt. Dishes are archived, never deleted.

## API

All under `/api/v1`. Success is `{ "data": …, "meta"?: … }`. Failure is `{ "error": { code, message, fields?, requestId } }`.

| Area | Endpoints |
|---|---|
| Health (outside `/v1`) | `GET /api/health/live`, `/api/health/ready` |
| Accounts | `POST /auth/register`, `/auth/join`, `/auth/login`, `/auth/logout`, `/auth/password`; `GET`, `PATCH /auth/me` |
| Browse | `GET /restaurants`, `/restaurants/:slug`, `/restaurants/:slug/slots?date=&party=`, `/photos/:id` |
| Live | `GET /live?after=` (what changed since) |
| Guest | `POST /bookings/quote`, `POST /bookings` (needs `Idempotency-Key`), `GET /bookings`, `/bookings/:id`; `POST /bookings/:id/cancel`, `/time`, `/read`; `GET`, `POST /bookings/:id/messages` |
| Restaurant | `GET /manage`; under `/manage/:rid`: `GET`, `PATCH`; `POST /resubmit`, `/photos`, `/broadcast`; `GET /bookings`; `POST /bookings/:id/status`, `/time`, `/read`; `GET`, `POST /bookings/:id/messages`; `GET`, `POST /menu`; `PATCH`, `DELETE /menu/:itemId` |
| Admin | under `/admin`: `GET /overview`, `/restaurants`, `/bookings`, `/accounts`, `/emails`, `/activity`; `PATCH /restaurants/:rid`; `POST /restaurants/:rid/review`, `/people`; `DELETE /restaurants/:rid/people/:userId`; `PATCH /accounts/:userId`; `POST /emails/:id/resend` |

Status codes: 400 malformed, 401 not signed in, 403 not allowed, 404 not found (also for other people's bookings, so their existence is
not revealed), 409 conflict with current state, 422 failed validation, 429 too many requests, 503 database unavailable.

## Security

- Passwords: Argon2id. Unknown emails cost one hash too, so timing does not reveal accounts.
- Cookie: HttpOnly, SameSite=Lax, Secure and `__Host-` prefixed in production. No token is readable by scripts.
- Cross-site requests: every change must carry an allowed `Origin`. No CORS headers are sent.
- Access: role and blocked state are read from the database on every request, with a check per restaurant and per booking.
- Input: strict schemas refuse unknown fields; identifiers are parsed before use. Uploads must really be JPEG, PNG or WebP and under 2 MB.
- Limits: sign-in, sign-up, booking, messages and uploads each have their own rate limit.
- Pages carry a strict content security policy. Logs never hold cookies, passwords, message text or bodies.

## Several copies of the server

Nothing that matters is kept in one process: sessions, live events, seats and the limits on sign-in, sign-up, booking, messages and uploads are
in MongoDB. Only the general flood limit (300 requests a minute per address) counts per copy. On a host that pauses the server after each
answer, emails and events still on their way are handed to the host to finish.

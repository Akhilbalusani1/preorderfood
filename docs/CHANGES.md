# What changed, and why

The original is intact on `main` at `ad56f8d`. This work is on `rebuild/v2`. Finding numbers refer to [AUDIT.md](AUDIT.md).

## Removed

| Removed | Reason |
|---|---|
| `backend/`: FastAPI, SQLAlchemy, SQLite | Ordering never worked (1), a fresh checkout had no tables (4), and MongoDB replaced the whole storage layer |
| JWT sign-in by email and phone number | No password, no way to revoke, readable by scripts (3, 12) |
| `backend/scripts/` | One-off scripts for the old file database; one could not run twice |
| `frontend/`: Create React App, Axios, 8 pages | Source of 74 known vulnerabilities and a build that fails on common hosts (5, 6, 7) |
| Both old READMEs | Described features that did not exist |

## Replaced

| Before | Now | Reason |
|---|---|---|
| Python and JavaScript | TypeScript throughout | One set of validation, money and order-state rules shared by both sides |
| SQLite file, floating-point money | MongoDB 8 replica set, whole paise | Transactions, validators, exact totals (23) |
| Create React App | Vite | Maintained, and no known vulnerabilities at the time of testing |
| Role chosen by the client | Role read from the database on every request | Anyone could become an administrator (2) |
| CORS open to every site | Same origin only, with an origin check on writes | (8) |
| Cart held in navigation state | Cart kept in the browser, priced by the server | Refreshing lost the order (15) |
| Raw exception text | Stable error codes with a request id | (22) |

## Added

- Passwords (Argon2id), revocable sessions, rate limits, security headers.
- Opening hours, notice period, places per quarter-hour, portion counts, sold-out marks, pausing.
- Duplicate-order protection, receipts that never change, cancellation with the simulated deposit returned.
- Kitchen orders desk, menu management, settings; admin kitchens, staff and activity log.
- Order tracking and history, profile, password change.
- One-command local MongoDB, repeatable demo data, health endpoints.
- 86 automated tests. The original had none.

## Kept

The idea: one kitchen per order, a chosen arrival time and a 30% advance.

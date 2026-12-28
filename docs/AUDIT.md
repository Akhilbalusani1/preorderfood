# Audit of the original repository

**Source:** `https://github.com/Akhilbalusani1/preorderfood`, branch `main`, commit `ad56f8d` ("first commit"), clean tree, 57 files.
The original is untouched on `main`. Findings marked **Reproduced** were observed by running a copy of the code; **Read** means found by reading it.

## What was there

- `backend/`: Python, FastAPI 0.109, SQLAlchemy, SQLite, JWT. About 600 lines of working code.
- `frontend/`: React 18, Create React App, Axios. Eight pages.
- Environment variables: `DATABASE_URL`, `SECRET_KEY`, `ALGORITHM`, `JWT_EXPIRE_MINUTES`, `DEBUG`, `REACT_APP_API_BASE_URL`.
- Database: a local SQLite file, `restaurant_preorder.db`, never committed. No remote database is referenced anywhere, so there was nothing to back up or migrate.
- No tests, no CI, no hosting configuration, no scheduled jobs, no file storage, no external services. The hosting provider cannot be determined from the repository.
- No secrets were found in the files or history.

## Critical

| # | Finding | Evidence |
|---|---|---|
| 1 | **No order could ever be placed.** `POST /orders` always returns 500 because it sets `advance_amount`, a column the `Order` model does not have. `price_per_item` on `OrderItem` is missing too | Reproduced: `TypeError: 'advance_amount' is an invalid keyword argument for Order` |
| 2 | **Anyone could register as an administrator** by sending `"role": "admin"` | Reproduced: 201 |
| 3 | **No passwords.** Email plus mobile number signs you in, and staff can see customers' mobile numbers | Reproduced |
| 4 | **A fresh checkout does not work.** Nothing creates the tables, so registration returns 500 while `/health` reports healthy | Reproduced |

## High

| # | Finding | Evidence |
|---|---|---|
| 5 | **The frontend does not build on a typical host.** With `CI=true`, lint warnings become errors | Reproduced: "Failed to compile" |
| 6 | `npm ci` fails: the lockfile disagrees with `package.json` over TypeScript | Reproduced |
| 7 | 74 known vulnerabilities in frontend dependencies: 4 critical, 40 high, 20 moderate, 10 low | Reproduced: `npm audit` |
| 8 | Any website may call the API with credentials: the CORS policy reflects every origin | Reproduced |
| 9 | Unlimited sign-in attempts | Reproduced: 40 wrong attempts, no limit |
| 10 | Negative quantities are accepted by the order schema, which would allow negative totals | Reproduced at schema level; finding 1 hides it |
| 11 | Every order line would be given the last item's price (`menu_cache[item.menu_item_id]` uses the wrong loop variable) | Read |
| 12 | Sign-in tokens sit in `localStorage`, readable by any injected script, and cannot be revoked | Read |

## Medium

| # | Finding | Evidence |
|---|---|---|
| 13 | A failed sign-in shows nothing: the page never displays the error | Read |
| 14 | Administrators land on `/admin`, a route that does not exist: a blank page | Read |
| 15 | Refreshing the cart or confirmation page loses the order; it lives in navigation state only | Read |
| 16 | The same amount is shown in ₹ in the cart and $ on the menu and confirmation | Read |
| 17 | Receipts would change when a menu price changed: lines hold no name or price snapshot | Read |
| 18 | No way to accept, prepare, complete or cancel an order. Paying sets it straight to `confirmed` | Read |
| 19 | No opening hours, capacity, stock or availability. Any future time is accepted, including 3 a.m. next year | Read |
| 20 | No duplicate-submission protection | Read |
| 21 | Creating a restaurant returned the owner's personal record | Reproduced |
| 22 | Server errors return raw exception text | Read |
| 23 | Money is stored as floating point | Read |
| 24 | N+1 queries on both order lists, and no pagination | Read |

## Low

- `create_admin.py` checks for `admin@example.com` but creates `admin@gmail.com`, so a second run fails.
- `add_address_column.py` and `check_db.py` are one-off scripts tied to a local file.
- Two unrelated `OrderItemCreate` and `OrderItemResponse` schemas; several unused schemas; duplicate configuration loading.
- CSS class names do not match the markup (`auth-box` and `auth-card`, `menu-card` and `menu-item`), so many styles never applied.
- Both READMEs describe things that do not exist: `CartContext`, `/api` prefixes, `.env.example`, a 20% advance (the code uses 30%).
- Order cards are clickable `div`s that the keyboard cannot reach; form labels are not linked to inputs.

## Remediation, in order of risk

1. Replace authentication and authorisation (2, 3, 8, 9, 12).
2. Replace persistence and ordering together (1, 4, 10, 11, 17–20, 23, 24).
3. Replace the build toolchain (5, 6, 7).
4. Rebuild the interface against the new API (13–16) and add the missing kitchen and admin workflows (18, 19).

**Recommendation: rebuild, keeping the concept.** The persistence, authentication, every route and most of the interface had to change, so repairing
in place would have cost more than it saved. What was worth keeping is the product idea: one kitchen per order, a chosen arrival time and a 30% advance.
See [ARCHITECTURE.md](ARCHITECTURE.md) for the stack.

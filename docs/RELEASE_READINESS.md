# Test results and release readiness

Measured on 28 December 2026 on one Windows 11 machine: Node 22.12, MongoDB 8.3.16, installed Chrome.

**Verdict: ready to demonstrate locally. Not ready for real customers or real money.** The gaps are listed below and in [DEPLOYMENT.md](DEPLOYMENT.md).

## Automated checks

| Check | Command | Passed | Failed | Skipped |
|---|---|---|---|---|
| Server: rules, API, security, outage, on a real replica set | `npm test -w server` | 91 | 0 | 0 |
| Interface units | `npm test -w web` | 12 | 0 | 0 |
| Browser journeys, layout, accessibility | `npm run test:e2e` | 40 | 0 | 0 |
| Lint | `npm run lint` | clean | | |
| Types, all workspaces | `npm run typecheck` | clean | | |
| Production build | `npm run build` | succeeds; about 508 kB script, 166 kB compressed, and 4 MB of photos loaded as needed | | |
| Known vulnerabilities | `npm audit` | 0 found | | |

Earlier runs failed while the work was in progress. Defects in the product were fixed in the product: headings out of order in the admin list,
and a scroll position carried from one page to another. Tests were corrected where they looked in the wrong place, clicked during a page
transition, ran out of time on a busy computer, or expected the position to survive a full page load, which it does not (see limitations).

## Drill in a fresh clone

| Check | Result |
|---|---|
| Installs, builds and starts its database from the README steps; database refuses unauthenticated reads | Pass |
| First seed adds 5 accounts, 6 restaurants, 48 dishes, 4 bookings and one restaurant waiting for approval; second adds none | Pass |
| MongoDB stopped under the running app: `live` 200, `ready` 503 in 2 s, API 503 in 5 s with no internal detail | Pass |
| MongoDB back: app recovers without a restart; the booking and session are still there | Pass, 2 s |
| Production mode: refuses an `http` origin; cookie is `__Host-`, Secure, HttpOnly, SameSite=Lax; HSTS, CSP and photos served | Pass |
| Bad settings stop the server without printing their value; logs hold no password | Pass |

The test suites were run in the working folder, not repeated in the clone.

## Vercel, checked locally

| Check | Result |
|---|---|
| Vercel's install and build commands on a clean copy | Pass |
| The API function with only the files it would ship with (843 files, 7.5 MB): starts, recovers from a bad setting, three first requests at once on an empty database, sign-up, secure cookie | Pass |
| Several copies on one database share sign-in limits and live updates | Pass |
| Pages get the same security headers as the server sends | Pass |

Vercel's own `vercel build` could not run here, because it needs a Windows permission for linked files. The real build on Vercel succeeded.
The drill above was run before this change, on the version with one open connection per page.

## What the tests cover

- **Booking:** seats held for the whole visit, last seats, last portion, repeated submission, outdated totals, holidays, closing time.
- **Contact:** messages both ways, updates without reloading, a new time asked for, agreed, refused, and refused when seats are gone.
- **Restaurants:** sign up, email to the admin, correct, accept, decline with a reason, send again, suspend, hide in an emergency.
- **Access:** no self-made admins; guests see only their bookings; owners only their restaurants; blocked accounts stop at once.
- **Attacks:** cross-site writes, operator injection, unknown fields, oversized bodies, false image files, repeated sign-in attempts.
- **Interface:** full journeys for every role; no sideways scrolling at 360, 768, 1280 and 1920 px; axe checks on every page at 360 and 1280 px;
  booking by keyboard; reduced motion; offline, outage and expired-session messages.

## Speed

One request at a time, on this machine while a browser test was also running: restaurants 9.8 ms median, menu 7.5 ms, bookings 9.9 ms; slowest of 40 each was
under 25 ms. It is not a load test and does not predict a hosted service.

## Not tested

- **Delivery through a real mail account.** Sending was tested with a stand-in; no account was available.
- Load or many simultaneous users beyond the race tests.
- Safari, Firefox and physical phones. Phone layouts were checked by size in Chrome.
- A screen reader used by a person. Automated accessibility checks find only some problems.
- On the live site: approval, booking, chat, cancellation and photo upload. macOS and Linux as development machines.
- An independent security review.

## Known limitations

- The advance is simulated. There is no SMS or password recovery, and email addresses are not verified.
- Seats are counted for the whole restaurant. There are no numbered tables, so a party of six may be offered seats that are spread out.
- A message takes up to about 3 seconds to appear on the other side, and up to 6 when no conversation is open.
- Notices reach people only while the app is open, apart from the emails about sign-up.
- A booking nobody finishes stays current after its arrival time until the restaurant closes it.
- Taps are ignored for about a third of a second while one page turns into the next.
- Reloading a long page returns to the top.
- India Standard Time only.
- ESLint 9 is used because version 10 needs a newer Node than 22.12. It is a development tool and is not shipped.

# Test results and release readiness

Measured on 28 December 2026 on one Windows 11 machine: Node 22.12, MongoDB 8.3.16, installed Chrome.

**Verdict: ready to demonstrate locally. Not ready for real customers or real money.** The gaps are listed below and in [DEPLOYMENT.md](DEPLOYMENT.md).

## Automated checks

| Check | Command | Passed | Failed | Skipped |
|---|---|---|---|---|
| Server: rules, API, security, outage, on a real replica set | `npm test -w server` | 59 | 0 | 0 |
| Interface units | `npm test -w web` | 8 | 0 | 0 |
| Browser journeys, layout, accessibility | `npm run test:e2e` | 19 | 0 | 0 |
| Lint | `npm run lint` | clean | | |
| Types, all workspaces | `npm run typecheck` | clean | | |
| Production build | `npm run build` | succeeds; 385 kB script, 122 kB compressed | | |
| Known vulnerabilities | `npm audit` | 0 found | | |

Every check in this table was repeated in a fresh clone with the same results.

Earlier runs failed while the work was in progress. The failures were fixed in the product where the product was wrong and in the test where
the test was wrong; no assertion was loosened to get a pass. Defects found this way include a deposit requested for ₹0, an outage reported as a 500,
an hours form too wide for phones, and a chosen pickup time that became unreadable under the pointer.

## Drill in the fresh clone

| Check | Result |
|---|---|
| Database starts from one command and refuses unauthenticated reads | Pass |
| First seed adds 3 accounts, 6 kitchens, 48 items, 3 orders; second adds none | Pass |
| MongoDB stopped under the running app: `live` 200, `ready` 503 in 2 s, API 503 in 5 s with no internal detail | Pass |
| MongoDB back: app recovers without a restart; the order and session are still there | Pass, 2 s |
| Production mode: refuses an `http` origin; cookie is `__Host-`, Secure, HttpOnly, SameSite=Lax; HSTS and CSP sent | Pass |
| Bad settings stop the server without printing their value; logs hold no password | Pass |

## What the tests cover

- **Money:** tax and deposit always balance; altered or outdated totals are refused; receipts survive menu changes.
- **Races:** last portion, last pickup place, repeated submission, two staff on one order, two sign-ups with one email.
- **Access:** no self-made admins; customers see only their orders; staff act only in their kitchens; removed access ends at once.
- **Attacks:** cross-site writes, operator injection, unknown fields, oversized bodies, repeated sign-in attempts.
- **Interface:** full journeys for all three roles; no sideways scrolling at 360, 768, 1280 and 1920 px; axe checks at 360 and 1280 px; keyboard ordering;
  reduced motion; offline, outage and expired-session messages.

## Speed

One request at a time, on this machine: kitchens list 4.5 ms median, menu 3.4 ms, order history 4.5 ms; slowest of 40 each was under 10 ms.
This shows nothing is obviously slow. It is not a load test and does not predict a hosted service.

## Not tested

- Load or many simultaneous users beyond the race tests.
- Safari, Firefox and physical phones. Phone layouts were checked by size in Chrome.
- A screen reader used by a person. Automated accessibility checks find only some problems.
- Any hosted environment, MongoDB Atlas or a real HTTPS proxy.
- macOS and Linux.
- An independent security review.

## Known limitations

- Deposits are simulated. There is no email, SMS or password recovery, and email addresses are not verified.
- Rate limits reset when the server restarts and are not shared between instances.
- An order nobody finishes stays current after its pickup time until staff close it.
- India Standard Time only.
- ESLint 9 is used because version 10 needs a newer Node than 22.12; npm marks version 9 as no longer supported. It is a development tool and is not shipped.

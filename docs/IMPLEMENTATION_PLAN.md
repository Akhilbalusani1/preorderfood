# Implementation checklist

A box is ticked only when its acceptance check has been run. Evidence is in [RELEASE_READINESS.md](RELEASE_READINESS.md).

- [x] **A. Discover:** original app run and its failures reproduced; audit, product and architecture documents written
- [x] **B. Foundation:** authenticated MongoDB starts from one command; health endpoints report a stopped database; seed run twice creates no duplicates
- [x] **B. Accounts:** register, sign in, sign out; a client-supplied role is refused; rate limit triggers
- [x] **C. Ordering:** a customer can order from an empty browser; totals are the server's; last portion and last slot cannot be oversold; repeat submission returns one order
- [x] **C. Kitchen and admin:** full status path works; staff cannot touch another kitchen; admin can add a kitchen and assign staff
- [x] **C. Interface:** works at 360, 768, 1280 and 1920 px; keyboard only; reduced motion; every state has a message
- [x] **D. Verification:** unit, integration, security, browser and accessibility suites, lint, types, build and audit pass from a clean clone
- [x] **E. Demonstration:** app running locally, change report delivered, **no deployment**

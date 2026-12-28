# Product specification

## The idea

Order from a local kitchen before you leave, choose the quarter-hour you will arrive, put down 30% so the
kitchen can start with confidence, and pay the rest at the counter. That concept (restaurant, menu, arrival
time, 30% advance) comes from the original repository and is kept. Everything around it was rethought.

**Value:** the customer does not queue; the kitchen knows what to cook and when.

## People

| Role | Goal | Can do |
|---|---|---|
| Visitor | See what is on and how soon | Browse kitchens, menus and pickup times without an account |
| Customer | Food ready on arrival | Place, track and cancel their own orders; edit their profile |
| Staff | Run the pass without surprises | Everything for the kitchens they are assigned to: orders, menu, hours, capacity |
| Admin | Run the marketplace | Create and edit kitchens, assign staff, read the activity log. Can also act as staff for any kitchen |

Registration always creates a customer. Staff access is granted by an admin to an existing account.
Only customers place orders.

## Journeys

1. **Order:** kitchens list (sorted by name, showing the next free pickup) → menu → ticket → sign in or
   register if needed → pick a time → review the server's bill → place the order → live status page.
2. **Kitchen:** new order appears → accept or decline → start preparing → ready → collected or no-show.
3. **Keep the menu honest:** mark an item sold out, set portions left, change a price, pause ordering.
4. **Admin:** create a kitchen → set its hours and capacity → assign a staff member.

## Business rules (all enforced on the server)

**Money.** Integers in paise. Line = unit price × quantity. Tax = subtotal × kitchen tax rate (5% by default),
rounded to the nearest paisa. Total = subtotal + tax. Deposit = 30% of the total, rounded. Balance = total − deposit.
The browser sends the total it displayed; if the server's total differs, the order is refused with `PRICE_CHANGED`
and the customer reviews the new bill. The browser's figure is never used as a price.

**Availability.** An item can be ordered when it is not archived, is marked available, and has enough portions
if a portion count is set. A blank count means unlimited. Placing an order takes portions; cancelling or declining returns them.

**Limits.** One kitchen per order, 1–20 of an item, at most 30 different items.

**Pickup times.** All times are India Standard Time. Slots are 15 minutes. A slot is offered when it is inside opening hours,
at least the kitchen's lead time away (30 minutes by default), no further ahead than its booking window (2 days by default),
and has fewer active orders than its capacity (6 by default). A paused or inactive kitchen offers none.

**Duplicate protection.** Each checkout attempt carries an idempotency key. Repeating it returns the original order.
Reusing the key for a different order is refused.

**Cancellation.** A customer can cancel while the order is `placed` or `accepted`, up to 30 minutes before pickup.
The simulated deposit is then marked returned. Staff can decline a new order or cancel an accepted, preparing or ready one with a reason;
the deposit is always marked returned. A no-show keeps the deposit.

### Order states

```
placed ──▶ accepted ──▶ preparing ──▶ ready ──▶ collected
  │            │             │           └────▶ no_show   (only after the pickup time)
  ├─▶ declined │             │           │
  └────────────┴─────────────┴───────────┴────▶ cancelled
```

`collected`, `no_show`, `declined` and `cancelled` are final. Any other move is refused with `INVALID_TRANSITION`.
Simultaneous updates are resolved by the database: one wins, the other is told the order has changed.

## Feature inventory

Included: kitchen search and cuisine filter, menu with vegetarian marks and filter, persistent single-kitchen ticket, pickup
picker, server-priced checkout, order tracking, history, cancellation, profile and password change, staff order board,
menu management, kitchen settings, admin kitchens, staff assignment, activity log.

## Demo boundaries

- **No money moves.** The deposit is simulated and every screen that mentions it says so. No card details are collected.
- Seeded kitchens, menus and accounts are fictional and flagged `isSample` in the database.
- There is no email or SMS. Status appears in the app, and there is no "forgot password" because it could not work honestly.
- No real restaurant receives orders.
- No food photographs are shown, because none would be of the actual (fictional) dishes.

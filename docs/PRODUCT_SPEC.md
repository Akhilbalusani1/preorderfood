# Product specification

## The idea

You decide to eat at a restaurant half an hour away. Other apps only reserve the table. Here one booking holds the **table** and
orders the **food**: you say when you will arrive, the kitchen cooks to that time, and the food is ready when you sit down. If plans
change on either side, you and the restaurant talk inside the booking.

This is for eating in. There is no takeaway or delivery.

## People

| Role | Can do |
|---|---|
| Visitor | Browse restaurants, menus and free tables without an account |
| Customer | Book a table with food, follow it, chat, ask for another time, cancel |
| Restaurant | Run its own bookings, dishes, prices, timings, holidays, seats, photos and visibility |
| Admin | Accept, correct, decline, suspend and restore restaurants; see every booking, account, email and change; block accounts; open any restaurant's dashboard |

An account has one role. Registering makes a customer, signing up a restaurant makes a restaurant account, and no form can make an admin.

## Journeys

1. **Book:** choose a restaurant → number of people → arrival time → dishes → review → book → live progress page.
2. **Serve:** the booking appears by itself → accept or decline → start cooking at the time shown → ready → seated → finished.
3. **Change of plan:** the guest asks for a later or different time. It changes only if the restaurant agrees and seats are free.
4. **Join:** a restaurant signs up → its details are emailed to the admin and shown under Requests → the owner prepares the menu while
   waiting → the admin accepts, or declines with a reason → the owner is emailed. A declined restaurant can correct its details and send them again.
5. **Emergency:** the owner turns off **Visible to customers**. The restaurant disappears at once and nobody new can book. Bookings already
   made stay, and the owner is offered one message to all of those guests.

## Rules (all enforced on the server)

**Who is shown.** Customers see a restaurant only when it is approved and visible. Name, area, address and licence are locked for the owner
once approved, because those are what the admin checked.

**Seats.** A restaurant sets how many guests it can seat. A booking holds one seat per person for 90 minutes. An arrival time is offered
only when the whole party fits for all 90 minutes. There are no numbered tables. At most 20 people per booking.

**Arrival times.** Every 15 minutes, India Standard Time, inside opening hours, at least the cooking time from now, no later than an hour
before closing, never on a holiday, and no further ahead than the restaurant allows (7 days by default).

**Money.** Whole paise. Tax = food × the restaurant's rate. Advance = 30% of the total, the rest is paid at the table. If a price changed
while the guest was reviewing, the booking is refused and the new bill is shown.

**Food.** 1 to 20 of a dish, at most 30 different dishes, one restaurant per booking. Dishes with a portion count cannot be oversold.

**Cancelling.** Guests can cancel until cooking starts and up to 30 minutes before arrival. A restaurant can decline or cancel with a reason.
In both cases the simulated advance is returned. A guest who does not come loses it.

**Chat.** Open from booking until 24 hours after the arrival time.

```
requested ──▶ confirmed ──▶ preparing ──▶ ready ──▶ seated ──▶ completed
   │  │           │             │          │ └────▶ no_show  (only after the arrival time)
   │  └▶ declined │             │          │
   └──────────────┴─────────────┴──────────┴──────▶ cancelled
```

## Demo boundaries

- **No money moves.** The advance is simulated and every screen that mentions it says so.
- The sample restaurants, menus, phone numbers and accounts are fictional.
- **Email is sent only when a mail account is set** in `.env`. Until then every email is kept under Admin > Emails.
- Photos are openly licensed pictures of each kind of dish, not of these fictional restaurants. Credits are at `/credits`.
- There is no SMS and no password recovery. Email addresses are not verified.

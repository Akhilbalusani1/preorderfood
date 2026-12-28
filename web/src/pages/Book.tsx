import type { CreateBookingInput } from '@pof/shared';
import { MAX_PARTY } from '@pof/shared';
import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { isCode } from '../api/client.ts';
import { useBook, useMe, useQuote, useRestaurant, useSlots } from '../api/hooks.ts';
import { Bill } from '../components/Bill.tsx';
import { TimePicker } from '../components/TimePicker.tsx';
import { DietMark, Empty, Field, Loading, PageTitle, Photo, Problem, Reveal, Stepper } from '../components/ui.tsx';
import { EMPTY, setCart, useCart, withQuantity, withVisit, type Cart } from '../lib/cart.ts';
import { dayAndTime, istDate, openingDate, rupees, timeOf } from '../lib/format.ts';

function BookForm({ cart, place }: { cart: Cart; place: NonNullable<Cart['restaurant']> }) {
  const navigate = useNavigate();
  const { data: me } = useMe();
  const { data: restaurant, error: closed } = useRestaurant(place.slug);
  const lines = cart.lines.map(({ itemId, quantity }) => ({ itemId, quantity }));
  const quote = useQuote({ restaurantId: place.id, lines });
  const book = useBook();
  // A dropped connection need not block booking: the server checks the total again.
  const blocked = isCode(quote.error, 'ITEM_UNAVAILABLE', 'NOT_FOUND') || isCode(closed, 'NOT_FOUND');
  const [note, setNote] = useState('');
  const [changing, setChanging] = useState(false);
  // The same attempt keeps its key across retries, so a lost reply cannot become a second booking.
  const attempt = useRef({ signature: '', key: '' });

  // A plan can sit in the browser for hours, so its time is checked against today's free tables.
  const slots = useSlots(place.slug, cart.arrivalAt ? istDate(new Date(cart.arrivalAt)) : '', cart.party);
  const slot = slots.data?.find((s) => s.startsAt === cart.arrivalAt);
  const timeGone = !!cart.arrivalAt && !!slots.data && !slots.isPlaceholderData && (!slot || slot.full);
  const picking = changing || !cart.arrivalAt || timeGone;

  const submit = () => {
    if (!quote.data || !cart.arrivalAt) return;
    const body: CreateBookingInput = {
      restaurantId: place.id,
      party: cart.party,
      lines,
      arrivalAt: cart.arrivalAt,
      note: note.trim(),
      expectedTotal: quote.data.bill.total,
    };
    const signature = JSON.stringify(body);
    if (attempt.current.signature !== signature) attempt.current = { signature, key: crypto.randomUUID() };
    book.mutate(
      { body, key: attempt.current.key },
      {
        onSuccess: (booking) => {
          setCart(EMPTY);
          void navigate(`/bookings/${booking.id}`, { replace: true, viewTransition: true, state: { justBooked: true } });
        },
      },
    );
  };
  const priceOf = (itemId: string) => quote.data?.lines.find((line) => line.itemId === itemId)?.unitPrice;

  return (
    <form
      className="book"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div>
        <section className="panel" aria-labelledby="table-title">
          <h2 id="table-title">Your table</h2>
          <div className="party">
            <span>People</span>
            <Stepper name="People" min={1} max={MAX_PARTY} quantity={cart.party} onChange={(party) => setCart(withVisit(cart, { party }))} />
          </div>
          {cart.arrivalAt && !timeGone && (
            <p className="arrive">
              Arriving <strong>{dayAndTime(cart.arrivalAt)}</strong>
              <button type="button" className="link" aria-expanded={picking} onClick={() => setChanging((c) => !c)}>
                {changing ? 'Keep this time' : 'Change time'}
              </button>
            </p>
          )}
          {timeGone && (
            <p className="notice notice-bad" role="alert">
              {timeOf(cart.arrivalAt)} is no longer free for {cart.party}. Choose another time.
            </p>
          )}
          <Reveal when={picking && !!restaurant}>
            {restaurant && (
              <TimePicker
                legend="When will you arrive?"
                slug={place.slug}
                dates={restaurant.arrivalDates}
                holidays={restaurant.holidays}
                firstDate={openingDate(cart.arrivalAt, restaurant)}
                party={cart.party}
                value={cart.arrivalAt}
                onChange={(arrivalAt) => {
                  setCart(withVisit(cart, { arrivalAt }));
                  setChanging(!arrivalAt);
                }}
              />
            )}
          </Reveal>
        </section>
        <section className="panel" aria-labelledby="food-title">
          <h2 id="food-title">On the table when you arrive</h2>
          <ul className="edit-lines">
            {cart.lines.map((line) => (
              <li key={line.itemId}>
                <Photo src={line.photo} name={line.name} />
                <span>
                  <DietMark diet={line.diet} /> {line.name}
                </span>
                <Stepper
                  name={line.name}
                  quantity={line.quantity}
                  max={null}
                  onChange={(quantity) => setCart(withQuantity(cart, { id: line.itemId, ...line }, quantity))}
                />
                <span className="amount">{rupees((priceOf(line.itemId) ?? line.price) * line.quantity)}</span>
              </li>
            ))}
          </ul>
          <Link to={`/r/${place.slug}`} viewTransition>
            Add more dishes
          </Link>
          <Field
            label="Note for the restaurant (optional)"
            hint="Allergies, a high chair, or something to celebrate."
            value={note}
            maxLength={200}
            onChange={(e) => setNote(e.target.value)}
          />
        </section>
      </div>
      <aside className="panel summary" aria-label="Bill">
        <h2>{place.name}</h2>
        {closed && isCode(closed, 'NOT_FOUND') ? (
          <Problem error={closed} />
        ) : quote.error && (blocked || !quote.data) ? (
          <Problem error={quote.error} retry={() => void quote.refetch()} />
        ) : quote.data ? (
          <Bill bill={quote.data.bill} />
        ) : (
          <Loading what="the bill" />
        )}
        <p className="small muted">The advance is simulated. You are not asked for card details and nothing is charged.</p>
        {book.error && <Problem error={book.error} />}
        {!me ? (
          <Link className="button button-wide" to="/sign-in?next=/book" viewTransition>
            Sign in to book
          </Link>
        ) : me.role !== 'customer' ? (
          <p className="notice">Use a customer account to book.</p>
        ) : (
          <button
            className="button button-wide"
            disabled={book.isPending || !quote.data || blocked || quote.isPlaceholderData || !cart.arrivalAt || timeGone}
          >
            {book.isPending ? 'Booking…' : cart.arrivalAt ? 'Book table and food' : 'Choose a time first'}
          </button>
        )}
      </aside>
    </form>
  );
}

export default function Book() {
  const cart = useCart();
  return (
    <>
      <PageTitle title="Review your booking" />
      {cart.restaurant && cart.lines.length ? (
        <BookForm cart={cart} place={cart.restaurant} />
      ) : (
        <Empty title="No dishes chosen yet.">
          <Link className="button" to={cart.restaurant ? `/r/${cart.restaurant.slug}` : '/'}>
            {cart.restaurant ? `Back to ${cart.restaurant.name}` : 'Choose a restaurant'}
          </Link>
        </Empty>
      )}
    </>
  );
}

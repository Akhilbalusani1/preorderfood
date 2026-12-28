import type { PlaceOrderInput } from '@pof/shared';
import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { isCode } from '../api/client.ts';
import { useKitchen, useMe, usePlaceOrder, useQuote, useSlots } from '../api/hooks.ts';
import { Bill } from '../components/Bill.tsx';
import { DietMark, Empty, Field, Loading, PageTitle, Problem, Stepper } from '../components/ui.tsx';
import { EMPTY, setCart, useCart, withQuantity, type Cart } from '../lib/cart.ts';
import { dayAndTime, dayOf, istDate, rupees, timeOf } from '../lib/format.ts';

interface PickerProps {
  slug: string;
  dates: string[];
  /** The first day with a free time, so late in the evening the picker opens on tomorrow. */
  firstDate: string;
  value: string;
  onChange: (iso: string) => void;
}

function PickupPicker({ slug, dates, firstDate, value, onChange }: PickerProps) {
  const [chosenDate, setDate] = useState(firstDate);
  const date = dates.includes(chosenDate) ? chosenDate : (dates[0] ?? '');
  const { data: slots, error, isPending, refetch } = useSlots(slug, date);
  const free = slots?.filter((slot) => !slot.full) ?? [];
  return (
    <fieldset className="pickup">
      <legend>When will you arrive?</legend>
      <div className="days">
        {dates.map((d) => (
          <label key={d}>
            <input
              type="radio"
              name="day"
              checked={d === date}
              onChange={() => {
                setDate(d);
                onChange('');
              }}
            />
            <span>{dayOf(d)}</span>
          </label>
        ))}
      </div>
      {isPending ? (
        <Loading what="times" />
      ) : !slots ? (
        <Problem error={error} retry={() => void refetch()} />
      ) : free.length === 0 ? (
        <p className="notice">No times are free {dayOf(date) === 'Today' ? 'for the rest of today' : 'that day'}. Try another day.</p>
      ) : (
        <div className="slots">
          {slots.map((slot) => (
            <label key={slot.startsAt}>
              <input
                type="radio"
                name="slot"
                value={slot.startsAt}
                checked={value === slot.startsAt}
                disabled={slot.full}
                onChange={() => onChange(slot.startsAt)}
              />
              <span>
                {timeOf(slot.startsAt)}
                {slot.full && <span className="sr"> full</span>}
              </span>
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}

function CheckoutForm({ cart, restaurant }: { cart: Cart; restaurant: NonNullable<Cart['restaurant']> }) {
  const navigate = useNavigate();
  const { data: me } = useMe();
  const { data: kitchen } = useKitchen(restaurant.slug);
  const lines = cart.lines.map(({ itemId, quantity }) => ({ itemId, quantity }));
  const quote = useQuote({ restaurantId: restaurant.id, lines });
  const place = usePlaceOrder();
  // A dropped connection need not block ordering: the server checks the total again when the order is placed.
  const blocked = isCode(quote.error, 'ITEM_UNAVAILABLE', 'KITCHEN_CLOSED', 'NOT_FOUND');
  const [pickupAt, setPickupAt] = useState('');
  const [note, setNote] = useState('');
  const [missingTime, setMissingTime] = useState(false);
  // The same attempt keeps its key across retries, so a lost reply cannot become a second order.
  const attempt = useRef({ signature: '', key: '' });

  const submit = () => {
    if (!quote.data) return;
    if (!pickupAt) return setMissingTime(true);
    const body: PlaceOrderInput = { restaurantId: restaurant.id, lines, pickupAt, note: note.trim(), expectedTotal: quote.data.bill.total };
    const signature = JSON.stringify(body);
    if (attempt.current.signature !== signature) attempt.current = { signature, key: crypto.randomUUID() };
    place.mutate(
      { body, key: attempt.current.key },
      {
        onSuccess: (order) => {
          setCart(EMPTY);
          void navigate(`/orders/${order.id}`, { replace: true, state: { justPlaced: true } });
        },
        onError: (error) => {
          if (isCode(error, 'SLOT_UNAVAILABLE')) setPickupAt('');
        },
      },
    );
  };
  const priceOf = (itemId: string) => quote.data?.lines.find((line) => line.itemId === itemId)?.unitPrice;

  return (
    <form
      className="checkout"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div>
        <section aria-labelledby="food-title">
          <h2 id="food-title">
            From <Link to={`/k/${restaurant.slug}`}>{restaurant.name}</Link>
          </h2>
          <ul className="edit-lines">
            {cart.lines.map((line) => (
              <li key={line.itemId}>
                <DietMark diet={line.diet} />
                <span>{line.name}</span>
                <Stepper
                  name={line.name}
                  quantity={line.quantity}
                  max={null}
                  onChange={(quantity) => setCart(withQuantity(cart, restaurant, { id: line.itemId, ...line }, quantity))}
                />
                <span className="amount">{rupees((priceOf(line.itemId) ?? line.price) * line.quantity)}</span>
              </li>
            ))}
          </ul>
        </section>
        {kitchen &&
          (kitchen.acceptingOrders ? (
            <PickupPicker
              slug={restaurant.slug}
              dates={kitchen.pickupDates}
              firstDate={kitchen.nextPickupAt ? istDate(new Date(kitchen.nextPickupAt)) : (kitchen.pickupDates[0] ?? '')}
              value={pickupAt}
              onChange={(iso) => {
                setPickupAt(iso);
                setMissingTime(false);
              }}
            />
          ) : (
            <p className="notice">{kitchen.name} has paused new orders. Your ticket is saved.</p>
          ))}
        <Field
          label="Note for the kitchen (optional)"
          hint="Allergies, or how you would like it packed."
          value={note}
          maxLength={200}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <aside className="ticket" aria-label="Bill">
        <h2>Bill</h2>
        {quote.error && (blocked || !quote.data) ? (
          <Problem error={quote.error} retry={() => void quote.refetch()} />
        ) : quote.data ? (
          <Bill bill={quote.data.bill} />
        ) : (
          <Loading what="the bill" />
        )}
        {pickupAt && (
          <p className="ticket-next">
            Pickup <strong>{dayAndTime(pickupAt)}</strong>
          </p>
        )}
        <p className="small">The deposit is simulated. You will not be asked for card details and nothing is charged.</p>
        {missingTime && (
          <p className="field-error" role="alert">
            Choose a pickup time first.
          </p>
        )}
        {place.error && <Problem error={place.error} />}
        {!me ? (
          <Link className="button button-wide" to="/sign-in?next=/checkout">
            Sign in to order
          </Link>
        ) : me.role !== 'customer' ? (
          <p className="notice">Use a customer account to order.</p>
        ) : (
          <button
            className="button button-wide"
            disabled={place.isPending || !quote.data || blocked || quote.isPlaceholderData || !kitchen?.acceptingOrders}
          >
            {place.isPending ? 'Placing your order…' : 'Place order'}
          </button>
        )}
      </aside>
    </form>
  );
}

export default function Checkout() {
  const cart = useCart();
  return (
    <>
      <PageTitle title="Your ticket" />
      {cart.restaurant ? (
        <CheckoutForm cart={cart} restaurant={cart.restaurant} />
      ) : (
        <Empty title="Nothing on it yet.">
          <Link className="button" to="/">
            Choose a kitchen
          </Link>
        </Empty>
      )}
    </>
  );
}

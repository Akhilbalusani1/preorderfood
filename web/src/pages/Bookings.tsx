import type { Booking, BookingStatus } from '@pof/shared';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { useAskNewTime, useBooking, useCancelBooking, useMyBookings, useRestaurant } from '../api/hooks.ts';
import { Bill, BillLines } from '../components/Bill.tsx';
import { Chat } from '../components/Chat.tsx';
import { Convergence, progressOf } from '../components/Convergence.tsx';
import { TimePicker } from '../components/TimePicker.tsx';
import { Confirm, Dialog, Empty, Icon, Loading, Marker, Pager, PageTitle, Photo, Problem, SPRING, useNow } from '../components/ui.tsx';
import { dayAndTime, dishes, istDate, people, span, STATUS_LABEL, timeOf } from '../lib/format.ts';

export function BookingList() {
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'past' ? 'past' : 'active';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const { data, error, isPending, refetch } = useMyBookings(view, page);
  return (
    <>
      <PageTitle title="My bookings" />
      <nav className="tabs" aria-label="Bookings">
        {(['active', 'past'] as const).map((v) => (
          <Link key={v} to={v === 'past' ? '?view=past' : '?'} aria-current={v === view ? 'page' : undefined}>
            <span>{v === 'past' ? 'Past' : 'Coming up'}</span>
            {v === view && <Marker id="bookings-view" />}
          </Link>
        ))}
      </nav>
      {isPending ? (
        <Loading what="your bookings" />
      ) : !data ? (
        <Problem error={error} retry={() => void refetch()} />
      ) : data.data.length === 0 ? (
        <Empty title={view === 'past' ? 'No past visits yet.' : 'Nothing booked.'}>
          <Link className="button" to="/">
            Find a table
          </Link>
        </Empty>
      ) : (
        <>
          <ul className="visits">
            {data.data.map((b, i) => (
              <motion.li key={b.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING, delay: i * 0.04 }}>
                <Link to={`/bookings/${b.id}`} viewTransition>
                  <Photo src={b.restaurant.photo} name={b.restaurant.name} />
                  <span>
                    <strong>{b.restaurant.name}</strong>
                    <span>
                      {dayAndTime(b.arrivalAt)}, {people(b.party)}
                    </span>
                    <span className="muted">{dishes(b.lines.reduce((sum, l) => sum + l.quantity, 0))}</span>
                  </span>
                  <span className={`state state-${b.status}`}>{STATUS_LABEL[b.status]}</span>
                  {b.unread > 0 && (
                    <span className="badge">
                      {b.unread}
                      <span className="sr"> unread messages</span>
                    </span>
                  )}
                </Link>
              </motion.li>
            ))}
          </ul>
          <Pager meta={data.meta} onPage={(p) => setParams({ view, page: String(p) })} />
        </>
      )}
    </>
  );
}

const STEPS: BookingStatus[] = ['requested', 'confirmed', 'preparing', 'ready', 'seated'];
const STEP_LABEL: Partial<Record<BookingStatus, string>> = {
  requested: 'Asked',
  confirmed: 'Confirmed',
  preparing: 'Cooking',
  ready: 'Ready',
  seated: 'Seated',
};
const ENDED: Partial<Record<BookingStatus, string>> = {
  completed: 'Thank you for coming',
  declined: 'They could not take this booking',
  cancelled: 'This booking was cancelled',
  no_show: 'This visit was missed',
};

function headline(b: Booking, now: number) {
  const left = Date.parse(b.arrivalAt) - now;
  if (ENDED[b.status]) return ENDED[b.status]!;
  if (b.status === 'seated') return 'Enjoy your meal';
  if (b.status === 'ready') return left > 0 ? `Everything is ready. See you in ${span(left)}` : 'Your table and food are ready';
  if (left <= 0) return 'They are expecting you now';
  return b.status === 'requested' ? `Waiting for ${b.restaurant.name} to say yes` : `On the table in ${span(left)}`;
}
function detail(b: Booking, now: number) {
  const cook = Date.parse(b.cookAt);
  if (b.status === 'requested') return 'Your seats are held. The answer appears here by itself.';
  if (b.status === 'confirmed')
    return cook > now ? `The kitchen starts at ${timeOf(b.cookAt)} so it is hot when you arrive.` : 'The kitchen is about to start.';
  if (b.status === 'preparing') return 'Your food is being cooked now.';
  if (b.status === 'ready') return 'Give your name at the door.';
  return '';
}

function Tracker({ booking: b }: { booking: Booking }) {
  const now = useNow();
  const reached = STEPS.indexOf(b.status === 'completed' ? 'seated' : b.status);
  const reason = b.history.at(-1)?.reason;
  const ended = !!ENDED[b.status];
  return (
    <section className={`tracker ${ended ? 'tracker-ended' : ''}`} aria-label="Progress">
      <p className="tracker-time">
        {dayAndTime(b.arrivalAt)}, {people(b.party)}
      </p>
      <AnimatePresence mode="wait" initial={false}>
        <motion.p
          key={b.status}
          className="tracker-head"
          role="status"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.22 }}
        >
          {headline(b, now)}
        </motion.p>
      </AnimatePresence>
      {(detail(b, now) || reason) && <p>{reason && ended ? `Reason: ${reason}` : detail(b, now)}</p>}
      {!ended && (
        <>
          <div className="meet">
            <Convergence {...progressOf(b, now)} />
            <p className="meet-guest">You</p>
            <p className="meet-kitchen">The kitchen</p>
          </div>
          <ol className="steps">
            {STEPS.map((s, i) => (
              <li key={s} className={i <= reached ? 'done' : ''} aria-current={i === reached ? 'step' : undefined}>
                {STEP_LABEL[s]}
                {i <= reached && <span className="sr"> done</span>}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

function NewTime({ booking: b, onClose }: { booking: Booking; onClose: () => void }) {
  const ask = useAskNewTime(b.id);
  const { data: restaurant, error } = useRestaurant(b.restaurant.slug);
  const [other, setOther] = useState(false);
  const [chosen, setChosen] = useState('');
  const later = [15, 30, 45, 60].map((m) => ({ m, iso: new Date(Date.parse(b.arrivalAt) + m * 60_000).toISOString() }));
  return (
    <Dialog title="Change your arrival time" onClose={onClose}>
      <p>
        You are expected at <strong>{timeOf(b.arrivalAt)}</strong>. {b.restaurant.name} has to agree before it changes.
      </p>
      <fieldset className="times">
        <legend>Running late?</legend>
        <div className="slots slots-later">
          {later.map(({ m, iso }) => (
            <label key={m}>
              <input type="radio" name="later" checked={!other && chosen === iso} onChange={() => (setOther(false), setChosen(iso))} />
              <span>
                {m} min later <small>{timeOf(iso)}</small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {other ? (
        restaurant ? (
          <TimePicker
            legend="Another time"
            slug={b.restaurant.slug}
            dates={restaurant.arrivalDates}
            holidays={restaurant.holidays}
            firstDate={istDate(new Date(b.arrivalAt))}
            party={b.party}
            value={chosen}
            onChange={setChosen}
          />
        ) : (
          error && <Problem error={error} />
        )
      ) : (
        <button type="button" className="link" onClick={() => (setOther(true), setChosen(''))}>
          Choose another time or day
        </button>
      )}
      {ask.error && <Problem error={ask.error} />}
      <div className="actions">
        <button type="button" className="button" disabled={!chosen || ask.isPending} onClick={() => ask.mutate(chosen, { onSuccess: onClose })}>
          {ask.isPending ? 'Asking…' : chosen ? `Ask for ${timeOf(chosen)}` : 'Ask for a new time'}
        </button>
        <button type="button" className="button button-quiet" onClick={onClose}>
          Keep {timeOf(b.arrivalAt)}
        </button>
      </div>
    </Dialog>
  );
}

export function BookingPage() {
  const { id = '' } = useParams();
  const { state } = useLocation() as { state: { justBooked?: boolean } | null };
  const { data: b, error, isPending, refetch } = useBooking(id);
  const cancel = useCancelBooking(id);
  const [open, setOpen] = useState<'cancel' | 'time' | null>(null);
  if (isPending) return <Loading what="your booking" />;
  if (!b)
    return (
      <>
        <PageTitle title="Booking" />
        <Problem error={error} retry={() => void refetch()} />
        <Link to="/bookings">My bookings</Link>
      </>
    );
  return (
    <>
      <div className="booking-head">
        <Photo src={b.restaurant.photo} name={b.restaurant.name} />
        <div>
          <PageTitle title={b.restaurant.name} />
          <p>{b.restaurant.address}</p>
          <p className="muted">Booking {b.number}</p>
        </div>
      </div>
      {state?.justBooked && b.status === 'requested' && (
        <motion.p
          className="booked"
          role="status"
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ ...SPRING, delay: 0.15 }}
        >
          <motion.span
            initial={{ scale: 0, rotate: -40 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ ...SPRING, stiffness: 260, damping: 14, delay: 0.35 }}
          >
            <Icon name="check" />
          </motion.span>
          Sent to {b.restaurant.name}. Your seats are held while they confirm.
        </motion.p>
      )}
      <Tracker booking={b} />
      {b.requestedArrivalAt && (
        <p className="notice" role="status">
          You asked to arrive <strong>{dayAndTime(b.requestedArrivalAt)}</strong>. Until they agree, your time stays {timeOf(b.arrivalAt)}.
        </p>
      )}
      <div className="actions">
        {b.canMove && (
          <button type="button" className="button" onClick={() => setOpen('time')}>
            <Icon name="clock" /> Running late or change time
          </button>
        )}
        {b.canCancel && (
          <button
            type="button"
            className="button button-quiet"
            onClick={() => {
              cancel.reset();
              setOpen('cancel');
            }}
          >
            Cancel booking
          </button>
        )}
      </div>
      <div className="booking-body">
        <section className="panel" aria-labelledby="chat-title">
          <h2 id="chat-title">Talk to {b.restaurant.name}</h2>
          <Chat
            bookingId={b.id}
            other={b.restaurant.name}
            phone={b.restaurant.phone}
            open={b.canChat}
            unread={b.unread}
            quick={['We are on our way', 'Stuck in traffic', 'We need a high chair']}
          />
        </section>
        <section className="panel" aria-labelledby="order-title">
          <h2 id="order-title">Your order</h2>
          <BillLines lines={b.lines} />
          <Bill bill={b.bill} deposit={b.depositStatus} />
          {b.note && (
            <p className="small">
              Your note: <q>{b.note}</q>
            </p>
          )}
        </section>
      </div>
      {open === 'time' && <NewTime booking={b} onClose={() => setOpen(null)} />}
      {open === 'cancel' && (
        <Confirm
          title="Cancel this booking?"
          action="Cancel booking"
          danger
          busy={cancel.isPending}
          error={cancel.error}
          onClose={() => setOpen(null)}
          onConfirm={() => cancel.mutate(undefined, { onSuccess: () => setOpen(null) })}
        >
          <p>Your table and food will be released, and the simulated advance is marked as returned.</p>
        </Confirm>
      )}
    </>
  );
}

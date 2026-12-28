import type { BookingStatus, Holiday, ManagedRestaurant, MenuItem, MenuItemInput, RestaurantBooking } from '@pof/shared';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, NavLink, useNavigate, useParams } from 'react-router';
import { fieldsOf } from '../api/client.ts';
import {
  useAnswerTime,
  useBroadcast,
  useMenu,
  useMoveBooking,
  useMyRestaurants,
  useRemoveItem,
  useResubmit,
  useRestaurantBookings,
  useSaveItem,
  useSaveRestaurant,
} from '../api/hooks.ts';
import { BookingTable } from '../components/BookingTable.tsx';
import { Chat } from '../components/Chat.tsx';
import { DetailsForm } from '../components/DetailsForm.tsx';
import { PhotoInput } from '../components/PhotoInput.tsx';
import {
  Confirm,
  Dialog,
  DietMark,
  Empty,
  Field,
  Icon,
  Loading,
  Marker,
  Pager,
  PageTitle,
  Photo,
  Problem,
  SPRING,
  Switch,
  useNow,
} from '../components/ui.tsx';
import { clock, dayAndTime, dayOf, istDate, people, rupees, span, timeOf, WEEKDAYS } from '../lib/format.ts';

/* ---------- Bookings ---------- */

const NEXT: Partial<Record<BookingStatus, { to: BookingStatus; label: string }>> = {
  requested: { to: 'confirmed', label: 'Accept' },
  confirmed: { to: 'preparing', label: 'Start cooking' },
  preparing: { to: 'ready', label: 'Food is ready' },
  ready: { to: 'seated', label: 'Guests seated' },
  seated: { to: 'completed', label: 'Finish visit' },
};
const LANES: { title: string; statuses: BookingStatus[]; empty: string }[] = [
  { title: 'New', statuses: ['requested'], empty: 'New bookings appear here by themselves.' },
  { title: 'To cook', statuses: ['confirmed', 'preparing'], empty: 'Nothing to cook yet.' },
  { title: 'Ready and seated', statuses: ['ready', 'seated'], empty: 'Nobody at the table yet.' },
];

/** When to start, in words that need no arithmetic from a busy kitchen. */
function CookTime({ booking: b, now }: { booking: RestaurantBooking; now: number }) {
  if (b.status !== 'confirmed') return null;
  const left = Date.parse(b.cookAt) - now;
  const due = left <= 0;
  return (
    <p className={`cook ${due ? 'cook-due' : ''}`}>
      <Icon name="clock" /> {due ? 'Start cooking now' : `Start cooking at ${timeOf(b.cookAt)}, in ${span(left)}`}
    </p>
  );
}

function Slip({ booking: b, rid }: { booking: RestaurantBooking; rid: string }) {
  const move = useMoveBooking(rid);
  const answer = useAnswerTime(rid);
  const [open, setOpen] = useState<'stop' | 'chat' | null>(null);
  const now = useNow(20_000);
  const next = NEXT[b.status];
  const stop: BookingStatus = b.status === 'requested' ? 'declined' : 'cancelled';
  const who = `${b.guest.name}, ${b.number}`;
  return (
    <motion.li layout layoutId={b.id} className={`slip slip-${b.status}`} transition={SPRING} exit={{ opacity: 0, scale: 0.9 }}>
      <p className="slip-top">
        <strong>{timeOf(b.arrivalAt)}</strong>
        <span>{dayOf(istDate(new Date(b.arrivalAt)))}</span>
        <span className="slip-party">{people(b.party)}</span>
      </p>
      <p className="slip-who">
        {b.guest.name} <span className="muted">{b.number}</span>
      </p>
      <CookTime booking={b} now={now} />
      <ul className="slip-lines">
        {b.lines.map((l) => (
          <li key={l.itemId}>
            <span className="qty">{l.quantity}</span> {l.name}
          </li>
        ))}
      </ul>
      {b.note && <p className="slip-note">{b.note}</p>}
      {b.requestedArrivalAt && (
        <div className="ask">
          <p>
            Asks to arrive <strong>{dayAndTime(b.requestedArrivalAt)}</strong> instead
          </p>
          {answer.error && <Problem error={answer.error} />}
          <div className="actions">
            <button
              type="button"
              className="button"
              disabled={answer.isPending}
              onClick={() => answer.mutate({ id: b.id, accept: true })}
              aria-label={`Agree to the new time, ${who}`}
            >
              Agree
            </button>
            <button
              type="button"
              className="button button-quiet"
              disabled={answer.isPending}
              onClick={() => answer.mutate({ id: b.id, accept: false })}
              aria-label={`Keep the old time, ${who}`}
            >
              Keep {timeOf(b.arrivalAt)}
            </button>
          </div>
        </div>
      )}
      {move.error && open !== 'stop' && <Problem error={move.error} />}
      <div className="actions">
        {next && (
          <button
            type="button"
            className="button"
            disabled={move.isPending}
            onClick={() => move.mutate({ id: b.id, to: next.to, reason: '' })}
            aria-label={`${next.label}, ${who}`}
          >
            {next.label}
          </button>
        )}
        <button type="button" className="button button-quiet" onClick={() => setOpen('chat')} aria-label={`Messages, ${who}`}>
          <Icon name="chat" /> Chat
          {b.unread > 0 && (
            <span className="badge">
              {b.unread}
              <span className="sr"> unread</span>
            </span>
          )}
        </button>
        {b.status === 'ready' && Date.parse(b.arrivalAt) < now && (
          <button type="button" className="link" disabled={move.isPending} onClick={() => move.mutate({ id: b.id, to: 'no_show', reason: '' })}>
            Did not come
          </button>
        )}
        {b.status !== 'seated' && (
          <button
            type="button"
            className="link link-bad"
            onClick={() => {
              move.reset();
              setOpen('stop');
            }}
            aria-label={`${stop === 'declined' ? 'Decline' : 'Cancel'}, ${who}`}
          >
            {stop === 'declined' ? 'Decline' : 'Cancel'}
          </button>
        )}
      </div>
      {open === 'stop' && (
        <Confirm
          title={`${stop === 'declined' ? 'Decline' : 'Cancel'} ${b.guest.name}’s booking?`}
          action={stop === 'declined' ? 'Decline booking' : 'Cancel booking'}
          danger
          reason="Reason, shown to the guest"
          busy={move.isPending}
          error={move.error}
          onClose={() => setOpen(null)}
          onConfirm={(reason) => move.mutate({ id: b.id, to: stop, reason }, { onSuccess: () => setOpen(null) })}
        >
          <p>The table is freed, and the simulated advance is marked as returned.</p>
        </Confirm>
      )}
      {open === 'chat' && (
        <Dialog title={b.guest.name} onClose={() => setOpen(null)}>
          <Chat
            bookingId={b.id}
            rid={rid}
            other={b.guest.name}
            phone={b.guest.phone}
            open={b.canChat}
            unread={b.unread}
            quick={['Your table is ready', 'We are running 10 minutes behind', 'Please call us']}
          />
        </Dialog>
      )}
    </motion.li>
  );
}

function BookingsTab({ rid }: { rid: string }) {
  const [page, setPage] = useState(1);
  const { data, error, isPending, refetch } = useRestaurantBookings(rid, 'active', page);
  if (isPending) return <Loading what="bookings" />;
  if (!data) return <Problem error={error} retry={() => void refetch()} />;
  return (
    <>
      <p className="sr" role="status">
        {data.meta.total} current bookings
      </p>
      {error && <Problem error={error} retry={() => void refetch()} />}
      <LayoutGroup>
        <div className="lanes">
          {LANES.map((lane) => {
            const bookings = data.data.filter((b) => lane.statuses.includes(b.status));
            return (
              <section key={lane.title} aria-label={lane.title}>
                <h2>
                  {lane.title} <span className="lane-count">{bookings.length}</span>
                </h2>
                {bookings.length === 0 && <p className="muted">{lane.empty}</p>}
                <ul>
                  <AnimatePresence initial={false}>
                    {bookings.map((b) => (
                      <Slip key={b.id} booking={b} rid={rid} />
                    ))}
                  </AnimatePresence>
                </ul>
              </section>
            );
          })}
        </div>
      </LayoutGroup>
      <Pager meta={data.meta} onPage={setPage} />
    </>
  );
}

function HistoryTab({ rid }: { rid: string }) {
  const [page, setPage] = useState(1);
  const { data, error, isPending, refetch } = useRestaurantBookings(rid, 'past', page);
  if (isPending) return <Loading what="past bookings" />;
  if (!data) return <Problem error={error} retry={() => void refetch()} />;
  if (!data.data.length) return <Empty title="No finished visits yet." />;
  return (
    <>
      <BookingTable bookings={data.data} label="Past bookings" />
      <Pager meta={data.meta} onPage={setPage} />
    </>
  );
}

/* ---------- Menu ---------- */

function ItemForm({ rid, item, sections, onClose }: { rid: string; item: MenuItem | null; sections: string[]; onClose: () => void }) {
  const save = useSaveItem(rid);
  const fields = fieldsOf(save.error);
  const [photo, setPhoto] = useState(item?.photo ?? '');
  const [name, setName] = useState(item?.name ?? '');
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '');
    const body: MenuItemInput = {
      name,
      description: text('description'),
      section: text('section'),
      price: Math.round(Number(text('price')) * 100),
      diet: text('diet') as MenuItemInput['diet'],
      photo,
      available: form.get('available') === 'on',
      stock: text('stock') === '' ? null : Number(text('stock')),
    };
    save.mutate({ id: item?.id ?? null, body }, { onSuccess: onClose });
  };
  return (
    <Dialog title={item ? `Edit ${item.name}` : 'Add a dish'} onClose={onClose}>
      <form onSubmit={submit}>
        {save.error && <Problem error={save.error} />}
        <PhotoInput rid={rid} name={name} value={photo} onChange={setPhoto} />
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} error={fields.name} />
        <Field label="Description" name="description" defaultValue={item?.description} maxLength={200} error={fields.description} />
        <Field
          label="Section"
          name="section"
          defaultValue={item?.section}
          list="sections"
          required
          minLength={2}
          maxLength={40}
          error={fields.section}
        />
        <datalist id="sections">
          {sections.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <div className="pair">
          <Field
            label="Price in rupees"
            name="price"
            type="number"
            inputMode="decimal"
            min={1}
            max={10000}
            step="0.01"
            defaultValue={item ? item.price / 100 : undefined}
            required
            error={fields.price}
          />
          <Field
            label="Portions left"
            name="stock"
            type="number"
            inputMode="numeric"
            min={0}
            max={9999}
            step={1}
            defaultValue={item?.stock ?? undefined}
            hint="Leave empty for no limit."
            error={fields.stock}
          />
        </div>
        <Field label="Type">
          {(props) => (
            <select {...props} name="diet" defaultValue={item?.diet ?? 'veg'}>
              <option value="veg">Vegetarian</option>
              <option value="egg">Contains egg</option>
              <option value="nonveg">Non-vegetarian</option>
            </select>
          )}
        </Field>
        <label className="check">
          <input type="checkbox" name="available" defaultChecked={item?.available ?? true} />
          On sale
        </label>
        <div className="actions">
          <button className="button" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : 'Save dish'}
          </button>
          <button type="button" className="button button-quiet" onClick={onClose}>
            Go back
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function MenuTab({ rid }: { rid: string }) {
  const { data: menu, error, isPending, refetch } = useMenu(rid);
  const save = useSaveItem(rid);
  const remove = useRemoveItem(rid);
  const [editing, setEditing] = useState<MenuItem | 'new' | null>(null);
  const [removing, setRemoving] = useState<MenuItem | null>(null);
  if (isPending) return <Loading what="the menu" />;
  if (!menu) return <Problem error={error} retry={() => void refetch()} />;
  const sections = [...new Set(menu.map((i) => i.section))];
  // Shows the new state at once; if saving fails, the box returns to what the server holds.
  const onSale = (item: MenuItem) => (save.isPending && save.variables.id === item.id ? save.variables.body.available : undefined) ?? item.available;
  return (
    <>
      <div className="actions">
        <button type="button" className="button" onClick={() => setEditing('new')}>
          Add a dish
        </button>
      </div>
      {save.error && !editing && <Problem error={save.error} />}
      {menu.length === 0 && (
        <Empty title="No dishes yet.">
          <p>Add at least one, so guests have something to order.</p>
        </Empty>
      )}
      {sections.map((section) => (
        <section key={section} className="menu-section" aria-label={section}>
          <h2>{section}</h2>
          <ul>
            {menu
              .filter((i) => i.section === section)
              .map((item) => (
                <li key={item.id} className="item item-manage">
                  <Photo src={item.photo} name={item.name} />
                  <div className="item-text">
                    <h3>
                      <DietMark diet={item.diet} /> {item.name}
                    </h3>
                    <p>
                      {rupees(item.price)}
                      {item.stock !== null && `, ${item.stock} left`}
                    </p>
                  </div>
                  <Switch
                    label={
                      <>
                        On sale<span className="sr">: {item.name}</span>
                      </>
                    }
                    checked={onSale(item)}
                    disabled={save.isPending}
                    onChange={(available) => save.mutate({ id: item.id, body: { available } })}
                  />
                  <div className="item-action">
                    <button type="button" className="link" onClick={() => setEditing(item)} aria-label={`Edit ${item.name}`}>
                      Edit
                    </button>
                    <button
                      type="button"
                      className="link link-bad"
                      onClick={() => {
                        remove.reset();
                        setRemoving(item);
                      }}
                      aria-label={`Remove ${item.name}`}
                    >
                      Remove
                    </button>
                  </div>
                </li>
              ))}
          </ul>
        </section>
      ))}
      {editing && <ItemForm rid={rid} item={editing === 'new' ? null : editing} sections={sections} onClose={() => setEditing(null)} />}
      {removing && (
        <Confirm
          title={`Remove ${removing.name}?`}
          action="Remove dish"
          danger
          busy={remove.isPending}
          error={remove.error}
          onClose={() => setRemoving(null)}
          onConfirm={() => remove.mutate(removing.id, { onSuccess: () => setRemoving(null) })}
        >
          <p>Customers will no longer see it. Existing bookings are not affected.</p>
        </Confirm>
      )}
    </>
  );
}

/* ---------- Settings ---------- */

const TIMES = Array.from({ length: 97 }, (_, i) => i * 15);

function Holidays({ holidays, onChange }: { holidays: Holiday[]; onChange: (holidays: Holiday[]) => void }) {
  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');
  const today = istDate(new Date());
  const taken = holidays.some((h) => h.date === date);
  return (
    <section aria-label="Holidays">
      <h2>Holidays</h2>
      <p className="muted">Guests cannot book on these days. For today, or an emergency, use the Visible switch above.</p>
      <ul className="holidays">
        <AnimatePresence initial={false}>
          {holidays
            .filter((h) => h.date >= today)
            .map((h) => (
              <motion.li key={h.date} layout initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }}>
                <strong>{dayOf(h.date)}</strong> <span>{h.reason}</span>
                <button
                  type="button"
                  className="link link-bad"
                  aria-label={`Remove holiday ${dayOf(h.date)}`}
                  onClick={() => onChange(holidays.filter((other) => other !== h))}
                >
                  Remove
                </button>
              </motion.li>
            ))}
        </AnimatePresence>
      </ul>
      <div className="holiday-add">
        <Field
          label="Date"
          type="date"
          min={today}
          value={date}
          onChange={(e) => setDate(e.target.value)}
          error={taken ? 'Already a holiday' : undefined}
        />
        <Field label="Reason (optional)" value={reason} maxLength={60} onChange={(e) => setReason(e.target.value)} />
        <button
          type="button"
          className="button button-quiet"
          disabled={!date || date < today || taken}
          onClick={() => {
            onChange([...holidays.filter((h) => h.date >= today), { date, reason: reason.trim() }].sort((a, b) => a.date.localeCompare(b.date)));
            setDate('');
            setReason('');
          }}
        >
          Add holiday
        </button>
      </div>
    </section>
  );
}

function TimingsTab({ restaurant: r }: { restaurant: ManagedRestaurant }) {
  const save = useSaveRestaurant(r.id);
  const [hours, setHours] = useState(r.hours);
  const [holidays, setHolidays] = useState(r.holidays);
  const fields = fieldsOf(save.error);
  const setDay = (day: number, value: ManagedRestaurant['hours'][number]) => setHours((all) => all.map((h, i) => (i === day ? value : h)));
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const n = (name: string) => Number(form.get(name));
    save.mutate({ hours, holidays, prepMinutes: n('prepMinutes'), daysAhead: n('daysAhead'), seats: n('seats') });
  };
  return (
    <form className="settings" onSubmit={submit}>
      {save.error && <Problem error={save.error} />}
      <h2>Opening hours</h2>
      <ul className="hours">
        {hours.map((day, i) => (
          <li key={WEEKDAYS[i]}>
            <label className="check">
              <input type="checkbox" checked={day !== null} onChange={(e) => setDay(i, e.target.checked ? { open: 660, close: 1320 } : null)} />
              {WEEKDAYS[i]}
            </label>
            {day ? (
              <span className="hours-range">
                <select aria-label={`${WEEKDAYS[i]} opens`} value={day.open} onChange={(e) => setDay(i, { ...day, open: Number(e.target.value) })}>
                  {TIMES.slice(0, -1).map((t) => (
                    <option key={t} value={t}>
                      {clock(t)}
                    </option>
                  ))}
                </select>{' '}
                to{' '}
                <select aria-label={`${WEEKDAYS[i]} closes`} value={day.close} onChange={(e) => setDay(i, { ...day, close: Number(e.target.value) })}>
                  {TIMES.slice(1).map((t) => (
                    <option key={t} value={t}>
                      {t === 1440 ? 'midnight' : clock(t)}
                    </option>
                  ))}
                </select>
              </span>
            ) : (
              <span className="muted">Closed</span>
            )}
            {fields[`hours.${i}`] && <span className="field-error">{fields[`hours.${i}`]}</span>}
          </li>
        ))}
      </ul>
      <Holidays holidays={holidays} onChange={setHolidays} />
      <h2>Tables and cooking</h2>
      <div className="trio">
        <Field
          label="Seats"
          name="seats"
          type="number"
          min={1}
          max={500}
          defaultValue={r.seats}
          required
          hint="For guests who book here."
          error={fields.seats}
        />
        <Field
          label="Cooking time, minutes"
          name="prepMinutes"
          type="number"
          min={10}
          max={240}
          defaultValue={r.prepMinutes}
          required
          hint="The shortest notice for a new booking."
          error={fields.prepMinutes}
        />
        <Field
          label="Days ahead"
          name="daysAhead"
          type="number"
          min={0}
          max={30}
          defaultValue={r.daysAhead}
          required
          hint="How early guests can book."
          error={fields.daysAhead}
        />
      </div>
      <div className="actions">
        <button className="button" disabled={save.isPending}>
          Save timings
        </button>
        <span role="status">{save.isSuccess && 'Saved.'}</span>
      </div>
    </form>
  );
}

/* ---------- Shell ---------- */

const TABS = [
  ['bookings', 'Bookings'],
  ['menu', 'Menu'],
  ['timings', 'Timings'],
  ['details', 'Details'],
  ['history', 'History'],
] as const;

/** Where the restaurant stands with the platform, and what the owner can do about it. */
function Standing({ restaurant: r }: { restaurant: ManagedRestaurant }) {
  const resubmit = useResubmit(r.id);
  if (r.status === 'approved') return null;
  if (r.status === 'pending')
    return (
      <div className="standing" role="status">
        <h2>We are checking your details</h2>
        <p>
          We will email you when that is done. Until then only you can see this page. Use the time to add your{' '}
          <Link to={`/manage/${r.id}/menu`}>dishes and prices</Link> and your <Link to={`/manage/${r.id}/timings`}>timings</Link>.
        </p>
      </div>
    );
  if (r.status === 'suspended')
    return (
      <div className="standing standing-bad" role="status">
        <h2>Suspended by PreOrderFood</h2>
        <p>Customers cannot find you. Existing bookings stay. Contact us to sort it out.</p>
      </div>
    );
  return (
    <div className="standing standing-bad" role="status">
      <h2>Not approved yet</h2>
      <p>
        Reason: <strong>{r.reviewNote}</strong>
      </p>
      <p>
        Correct it under <Link to={`/manage/${r.id}/details`}>Details</Link>, then send it again.
      </p>
      {resubmit.error && <Problem error={resubmit.error} />}
      <button type="button" className="button" disabled={resubmit.isPending} onClick={() => resubmit.mutate(undefined)}>
        Send again
      </button>
    </div>
  );
}

/** The emergency switch. Turning it off hides the restaurant at once and offers to warn guests who already booked. */
function Visibility({ restaurant: r }: { restaurant: ManagedRestaurant }) {
  const save = useSaveRestaurant(r.id);
  const { data: upcoming, refetch } = useRestaurantBookings(r.id, 'active', 1);
  const [warning, setWarning] = useState(false);
  const shown = save.isPending ? (save.variables.visible ?? r.visible) : r.visible;
  if (r.status !== 'approved') return null;
  // Asks again after hiding: someone may have booked in the seconds before.
  const offerWarning = async () => setWarning(!!(await refetch()).data?.meta.total);
  return (
    <div className={`visibility ${shown ? '' : 'visibility-off'}`}>
      <Switch
        label="Visible to customers"
        checked={shown}
        disabled={save.isPending}
        onChange={(visible) => save.mutate({ visible }, { onSuccess: () => void (visible ? setWarning(false) : offerWarning()) })}
      />
      <p role="status">{shown ? 'Customers can find you and book.' : 'Hidden. Nobody can find you or book.'}</p>
      {save.error && <Problem error={save.error} />}
      {warning && <Warn rid={r.id} count={upcoming?.meta.total ?? 0} onClose={() => setWarning(false)} />}
    </div>
  );
}

function Warn({ rid, count, onClose }: { rid: string; count: number; onClose: () => void }) {
  const broadcast = useBroadcast(rid);
  const [text, setText] = useState('We have to close unexpectedly. We are sorry. Please call us about your booking.');
  return (
    <Dialog title="You are hidden now" onClose={onClose}>
      {broadcast.data ? (
        <>
          <p role="status">Sent to {broadcast.data.sent === 1 ? '1 booking' : `${broadcast.data.sent} bookings`}.</p>
          <button type="button" className="button" onClick={onClose}>
            Done
          </button>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            broadcast.mutate(text.trim());
          }}
        >
          <p>
            {count === 1 ? '1 booking is' : `${count} bookings are`} still to come, and stay in place until you cancel them. Send those guests a
            message?
          </p>
          <Field label="Message to every guest with a booking">
            {(props) => <textarea {...props} rows={3} value={text} onChange={(e) => setText(e.target.value)} required maxLength={500} />}
          </Field>
          {broadcast.error && <Problem error={broadcast.error} />}
          <div className="actions">
            <button className="button" disabled={broadcast.isPending || !text.trim()}>
              {broadcast.isPending ? 'Sending…' : 'Send message'}
            </button>
            <button type="button" className="button button-quiet" onClick={onClose}>
              Not now
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

export default function Manage() {
  const { rid, tab = 'bookings' } = useParams();
  const navigate = useNavigate();
  const { data: restaurants, error, isPending, refetch } = useMyRestaurants();
  const r = restaurants?.find((k) => k.id === rid);
  if (isPending) return <Loading what="your restaurants" />;
  if (!restaurants) return <Problem error={error} retry={() => void refetch()} />;
  if (!restaurants.length)
    return (
      <>
        <PageTitle title="Dashboard" />
        <Empty title="There are no restaurants yet." />
      </>
    );
  if (!r || !TABS.some(([key]) => key === tab)) return <Navigate to={`/manage/${r?.id ?? restaurants[0]!.id}/bookings`} replace />;
  return (
    <>
      <div className="desk-head">
        <PageTitle title={r.name} />
        {restaurants.length > 1 && (
          <Field label="Restaurant">
            {(props) => (
              <select {...props} value={r.id} onChange={(e) => void navigate(`/manage/${e.target.value}/${tab}`)}>
                {restaurants.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        <Visibility key={r.id} restaurant={r} />
      </div>
      <Standing restaurant={r} />
      <nav className="tabs" aria-label="Dashboard">
        {TABS.map(([key, label]) => (
          <NavLink key={key} to={`/manage/${r.id}/${key}`}>
            {({ isActive }) => (
              <>
                <span>{label}</span>
                {isActive && <Marker id="manage-tab" />}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <motion.div key={`${r.id}-${tab}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
        {tab === 'bookings' && <BookingsTab rid={r.id} />}
        {tab === 'history' && <HistoryTab rid={r.id} />}
        {tab === 'menu' && <MenuTab rid={r.id} />}
        {tab === 'timings' && <TimingsTab restaurant={r} />}
        {tab === 'details' && <DetailsForm restaurant={r} />}
      </motion.div>
    </>
  );
}

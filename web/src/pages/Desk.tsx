import type { MenuItem, MenuItemInput, OrderStatus, StaffOrder, StaffRestaurant } from '@pof/shared';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, NavLink, useNavigate, useParams } from 'react-router';
import { fieldsOf } from '../api/client.ts';
import { useKitchenOrders, useMoveOrder, useMyKitchens, useRemoveItem, useSaveItem, useSaveSettings, useStaffMenu } from '../api/hooks.ts';
import { Confirm, Dialog, DietMark, Empty, Field, Loading, Pager, PageTitle, Problem } from '../components/ui.tsx';
import { clock, dayAndTime, dayOf, istDate, rupees, STATUS_LABEL, timeOf, WEEKDAYS } from '../lib/format.ts';

/* ---------- Orders ---------- */

const NEXT: Partial<Record<OrderStatus, { to: OrderStatus; label: string }>> = {
  placed: { to: 'accepted', label: 'Accept' },
  accepted: { to: 'preparing', label: 'Start preparing' },
  preparing: { to: 'ready', label: 'Mark ready' },
  ready: { to: 'collected', label: 'Hand over' },
};
const LANES: { title: string; statuses: OrderStatus[]; empty: string }[] = [
  { title: 'New', statuses: ['placed'], empty: 'No new orders.' },
  { title: 'In the kitchen', statuses: ['accepted', 'preparing'], empty: 'Nothing cooking.' },
  { title: 'Ready', statuses: ['ready'], empty: 'Nothing waiting.' },
];

function Slip({ order, rid }: { order: StaffOrder; rid: string }) {
  const move = useMoveOrder(rid);
  const [stopping, setStopping] = useState(false);
  const [now] = useState(Date.now);
  const next = NEXT[order.status];
  const stop: OrderStatus = order.status === 'placed' ? 'declined' : 'cancelled';
  return (
    <li className="slip">
      <p className="slip-top">
        <strong>{timeOf(order.pickupAt)}</strong>
        <span>{dayOf(istDate(new Date(order.pickupAt)))}</span>
        <span className="slip-number">{order.number}</span>
      </p>
      <ul className="slip-lines">
        {order.lines.map((l) => (
          <li key={l.itemId}>
            <span className="qty">{l.quantity}</span> {l.name}
          </li>
        ))}
      </ul>
      {order.note && <p className="slip-note">{order.note}</p>}
      <p className="muted">
        {order.customer.name}, <a href={`tel:${order.customer.phone}`}>{order.customer.phone}</a>. Collect {rupees(order.bill.balance)}
      </p>
      {order.status === 'accepted' && <p className="muted">Accepted, not started</p>}
      {move.error && !stopping && <Problem error={move.error} />}
      <div className="actions">
        {next && (
          <button
            type="button"
            className="button"
            disabled={move.isPending}
            onClick={() => move.mutate({ id: order.id, to: next.to, reason: '' })}
            aria-label={`${next.label}, order ${order.number}`}
          >
            {next.label}
          </button>
        )}
        {order.status === 'ready' && Date.parse(order.pickupAt) < now && (
          <button
            type="button"
            className="button button-quiet"
            disabled={move.isPending}
            onClick={() => move.mutate({ id: order.id, to: 'no_show', reason: '' })}
          >
            No-show
          </button>
        )}
        <button
          type="button"
          className="link link-bad"
          onClick={() => {
            move.reset();
            setStopping(true);
          }}
          aria-label={`${stop === 'declined' ? 'Decline' : 'Cancel'} order ${order.number}`}
        >
          {stop === 'declined' ? 'Decline' : 'Cancel'}
        </button>
      </div>
      {stopping && (
        <Confirm
          title={`${stop === 'declined' ? 'Decline' : 'Cancel'} ${order.number}?`}
          action={stop === 'declined' ? 'Decline order' : 'Cancel order'}
          danger
          needsReason
          busy={move.isPending}
          error={move.error}
          onClose={() => setStopping(false)}
          onConfirm={(reason) => move.mutate({ id: order.id, to: stop, reason }, { onSuccess: () => setStopping(false) })}
        >
          <p>The customer sees your reason, and the simulated deposit is marked as returned.</p>
        </Confirm>
      )}
    </li>
  );
}

function OrdersTab({ rid }: { rid: string }) {
  const [page, setPage] = useState(1);
  const { data, error, isPending, refetch } = useKitchenOrders(rid, 'active', page);
  if (isPending) return <Loading what="orders" />;
  if (!data) return <Problem error={error} retry={() => void refetch()} />;
  return (
    <>
      <p className="sr" role="status">
        {data.meta.total} current orders
      </p>
      {error && <Problem error={error} retry={() => void refetch()} />}
      <div className="lanes">
        {LANES.map((lane) => {
          const orders = data.data.filter((o) => lane.statuses.includes(o.status));
          return (
            <section key={lane.title} aria-label={lane.title}>
              <h2>
                {lane.title} <span className="muted">{orders.length}</span>
              </h2>
              {orders.length ? (
                <ul>
                  {orders.map((o) => (
                    <Slip key={o.id} order={o} rid={rid} />
                  ))}
                </ul>
              ) : (
                <p className="muted">{lane.empty}</p>
              )}
            </section>
          );
        })}
      </div>
      <Pager meta={data.meta} onPage={setPage} />
    </>
  );
}

function HistoryTab({ rid }: { rid: string }) {
  const [page, setPage] = useState(1);
  const { data, error, isPending, refetch } = useKitchenOrders(rid, 'past', page);
  if (isPending) return <Loading what="past orders" />;
  if (!data) return <Problem error={error} retry={() => void refetch()} />;
  if (!data.data.length) return <Empty title="No finished orders yet." />;
  return (
    <>
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Past orders">
        <table>
          <thead>
            <tr>
              <th>Order</th>
              <th>Pickup</th>
              <th>Customer</th>
              <th>Outcome</th>
              <th className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            {data.data.map((o) => (
              <tr key={o.id}>
                <td>{o.number}</td>
                <td>{dayAndTime(o.pickupAt)}</td>
                <td>{o.customer.name}</td>
                <td>{STATUS_LABEL[o.status]}</td>
                <td className="num">{rupees(o.bill.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager meta={data.meta} onPage={setPage} />
    </>
  );
}

/* ---------- Menu ---------- */

function ItemForm({ rid, item, sections, onClose }: { rid: string; item: MenuItem | null; sections: string[]; onClose: () => void }) {
  const save = useSaveItem(rid);
  const fields = fieldsOf(save.error);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '');
    const body: MenuItemInput = {
      name: text('name'),
      description: text('description'),
      section: text('section'),
      price: Math.round(Number(text('price')) * 100),
      diet: text('diet') as MenuItemInput['diet'],
      available: form.get('available') === 'on',
      stock: text('stock') === '' ? null : Number(text('stock')),
    };
    save.mutate({ id: item?.id ?? null, body }, { onSuccess: onClose });
  };
  return (
    <Dialog title={item ? `Edit ${item.name}` : 'Add a dish'} onClose={onClose}>
      <form onSubmit={submit}>
        {save.error && <Problem error={save.error} />}
        <Field label="Name" name="name" defaultValue={item?.name} required minLength={2} maxLength={80} error={fields.name} />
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
  const { data: menu, error, isPending, refetch } = useStaffMenu(rid);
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
      {menu.length === 0 && <Empty title="No dishes yet." />}
      {sections.map((section) => (
        <section key={section} className="menu-section" aria-label={section}>
          <h2>{section}</h2>
          <ul>
            {menu
              .filter((i) => i.section === section)
              .map((item) => (
                <li key={item.id} className="item item-manage">
                  <DietMark diet={item.diet} />
                  <div className="item-text">
                    <h3>{item.name}</h3>
                    <p>
                      {rupees(item.price)}
                      {item.stock !== null && `, ${item.stock} left`}
                    </p>
                  </div>
                  <label className="check">
                    <input
                      type="checkbox"
                      aria-label={`On sale: ${item.name}`}
                      checked={onSale(item)}
                      disabled={save.isPending}
                      onChange={(e) => save.mutate({ id: item.id, body: { available: e.target.checked } })}
                    />
                    On sale
                  </label>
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
          <p>Customers will no longer see it. Existing orders are not affected.</p>
        </Confirm>
      )}
    </>
  );
}

/* ---------- Settings ---------- */

const TIMES = Array.from({ length: 97 }, (_, i) => i * 15);

function SettingsTab({ kitchen }: { kitchen: StaffRestaurant }) {
  const save = useSaveSettings(kitchen.id);
  const [hours, setHours] = useState(kitchen.hours);
  const fields = fieldsOf(save.error);
  const setDay = (day: number, value: StaffRestaurant['hours'][number]) => setHours((all) => all.map((h, i) => (i === day ? value : h)));
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const n = (name: string) => Number(form.get(name));
    save.mutate({ hours, leadMinutes: n('leadMinutes'), daysAhead: n('daysAhead'), slotCapacity: n('slotCapacity') });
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
      <h2>Pace</h2>
      <div className="trio">
        <Field
          label="Notice needed, minutes"
          name="leadMinutes"
          type="number"
          min={15}
          max={240}
          defaultValue={kitchen.leadMinutes}
          required
          error={fields.leadMinutes}
        />
        <Field
          label="Orders per 15 minutes"
          name="slotCapacity"
          type="number"
          min={1}
          max={100}
          defaultValue={kitchen.slotCapacity}
          required
          error={fields.slotCapacity}
        />
        <Field label="Days ahead" name="daysAhead" type="number" min={0} max={7} defaultValue={kitchen.daysAhead} required error={fields.daysAhead} />
      </div>
      <div className="actions">
        <button className="button" disabled={save.isPending}>
          Save settings
        </button>
        <span role="status">{save.isSuccess && 'Saved.'}</span>
      </div>
    </form>
  );
}

/* ---------- Shell ---------- */

const TABS = [
  ['orders', 'Orders'],
  ['history', 'History'],
  ['menu', 'Menu'],
  ['settings', 'Hours and pace'],
] as const;

export default function Desk() {
  const { rid, tab = 'orders' } = useParams();
  const navigate = useNavigate();
  const { data: kitchens, error, isPending, refetch } = useMyKitchens();
  const kitchen = kitchens?.find((k) => k.id === rid);
  const pause = useSaveSettings(rid ?? '');
  if (isPending) return <Loading what="your kitchens" />;
  if (!kitchens) return <Problem error={error} retry={() => void refetch()} />;
  if (!kitchens.length)
    return (
      <>
        <PageTitle title="Orders desk" />
        <Empty title="There are no kitchens yet.">
          <Link className="button" to="/admin">
            Add one
          </Link>
        </Empty>
      </>
    );
  if (!kitchen || !TABS.some(([key]) => key === tab)) return <Navigate to={`/kitchen/${kitchen?.id ?? kitchens[0]!.id}/orders`} replace />;
  return (
    <>
      <div className="desk-head">
        <PageTitle title={kitchen.name} />
        {kitchens.length > 1 && (
          <Field label="Kitchen">
            {(props) => (
              <select {...props} value={kitchen.id} onChange={(e) => void navigate(`/kitchen/${e.target.value}/${tab}`)}>
                {kitchens.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        <p className={`desk-state ${kitchen.acceptingOrders ? '' : 'desk-paused'}`}>
          <span role="status">{!kitchen.active ? 'Hidden by an admin' : kitchen.acceptingOrders ? 'Taking orders' : 'New orders paused'}</span>
          <button
            type="button"
            className="button button-quiet"
            disabled={pause.isPending}
            onClick={() => pause.mutate({ acceptingOrders: !kitchen.acceptingOrders })}
          >
            {kitchen.acceptingOrders ? 'Pause orders' : 'Resume orders'}
          </button>
        </p>
      </div>
      {pause.error && <Problem error={pause.error} />}
      <nav className="tabs" aria-label="Orders desk">
        {TABS.map(([key, label]) => (
          <NavLink key={key} to={`/kitchen/${kitchen.id}/${key}`}>
            {label}
          </NavLink>
        ))}
      </nav>
      {tab === 'orders' && <OrdersTab key={kitchen.id} rid={kitchen.id} />}
      {tab === 'history' && <HistoryTab key={kitchen.id} rid={kitchen.id} />}
      {tab === 'menu' && <MenuTab key={kitchen.id} rid={kitchen.id} />}
      {tab === 'settings' && <SettingsTab key={kitchen.id} kitchen={kitchen} />}
    </>
  );
}

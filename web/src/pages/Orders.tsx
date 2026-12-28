import type { Order as OrderType, OrderStatus } from '@pof/shared';
import { CANCEL_CUTOFF_MINUTES } from '@pof/shared';
import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { isCode } from '../api/client.ts';
import { useCancelOrder, useMyOrders, useOrder } from '../api/hooks.ts';
import { Bill, BillLines } from '../components/Bill.tsx';
import { Confirm, Empty, Loading, Pager, PageTitle, Problem } from '../components/ui.tsx';
import { dayAndTime, dayOf, istDate, rupees, STATUS_LABEL, timeOf } from '../lib/format.ts';

export function OrderList() {
  const [view, setView] = useState<'active' | 'past'>('active');
  const [page, setPage] = useState(1);
  const { data, error, isPending, refetch } = useMyOrders(view, page);
  const show = (next: 'active' | 'past') => {
    setView(next);
    setPage(1);
  };
  return (
    <>
      <PageTitle title="My orders" />
      <div className="tabs" role="group" aria-label="Which orders">
        <button type="button" aria-pressed={view === 'active'} onClick={() => show('active')}>
          Current
        </button>
        <button type="button" aria-pressed={view === 'past'} onClick={() => show('past')}>
          Past
        </button>
      </div>
      {isPending ? (
        <Loading what="your orders" />
      ) : !data ? (
        <Problem error={error} retry={() => void refetch()} />
      ) : data.data.length === 0 ? (
        <Empty title={view === 'active' ? 'No orders on the way.' : 'No past orders yet.'}>
          {view === 'active' && (
            <Link className="button" to="/">
              Choose a kitchen
            </Link>
          )}
        </Empty>
      ) : (
        <ul className="board">
          {data.data.map((order) => (
            <li key={order.id}>
              <Link className="board-row" to={`/orders/${order.id}`}>
                <span className="board-time">
                  <strong>{timeOf(order.pickupAt)}</strong>
                  <span>{dayOf(istDate(new Date(order.pickupAt)))}</span>
                </span>
                <span className="board-name">
                  <strong>{order.restaurant.name}</strong>
                  <span>{order.lines.map((l) => `${l.quantity} × ${l.name}`).join(', ')}</span>
                </span>
                <span className="board-where">
                  <span className={`status status-${order.status}`}>{STATUS_LABEL[order.status]}</span>
                  <span>{rupees(order.bill.total)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {data && <Pager meta={data.meta} onPage={setPage} />}
    </>
  );
}

const STEPS: OrderStatus[] = ['placed', 'accepted', 'preparing', 'ready', 'collected'];
const STEP_LABEL = ['Order sent', 'Accepted', 'Being prepared', 'Ready', 'Collected'];

function Progress({ order }: { order: OrderType }) {
  const at = STEPS.indexOf(order.status);
  return (
    <ol className="steps">
      {STEPS.map((step, i) => {
        const event = order.history.find((h) => h.status === step);
        return (
          <li
            key={step}
            className={i < at || order.status === 'collected' ? 'done' : i === at ? 'now' : ''}
            aria-current={i === at ? 'step' : undefined}
          >
            <span>{STEP_LABEL[i]}</span>
            {event && <time dateTime={event.at}>{timeOf(event.at)}</time>}
          </li>
        );
      })}
    </ol>
  );
}

function headline(order: OrderType) {
  switch (order.status) {
    case 'placed':
      return 'Sent to the kitchen. They will confirm shortly.';
    case 'accepted':
      return 'The kitchen has accepted your order.';
    case 'preparing':
      return 'Your food is being prepared.';
    case 'ready':
      return 'Your food is ready. Show this number at the counter.';
    case 'collected':
      return 'Collected. Enjoy your meal.';
    case 'declined':
      return 'The kitchen could not take this order.';
    case 'cancelled':
      return 'This order was cancelled.';
    case 'no_show':
      return 'This order was not collected.';
  }
}

export function OrderPage() {
  const { id = '' } = useParams();
  const { data: order, error, isPending, refetch } = useOrder(id);
  const cancel = useCancelOrder(id);
  const [confirming, setConfirming] = useState(false);
  const justPlaced = Boolean((useLocation().state as { justPlaced?: boolean } | null)?.justPlaced);

  if (isPending) return <Loading what="your order" />;
  if (!order) {
    return isCode(error, 'NOT_FOUND', 'BAD_REQUEST') ? (
      <>
        <PageTitle title="Order not found" />
        <Empty title="It is not in your account.">
          <Link className="button" to="/orders">
            My orders
          </Link>
        </Empty>
      </>
    ) : (
      <Problem error={error} retry={() => void refetch()} />
    );
  }
  const offPath = !STEPS.includes(order.status);
  const reason = order.history.at(-1)?.reason;
  return (
    <>
      <Link to="/orders" className="back">
        My orders
      </Link>
      <div className="order">
        <div>
          <PageTitle title={`Order ${order.number}`} />
          <p className="order-when">
            <span>Pickup</span>
            <strong>{timeOf(order.pickupAt)}</strong>
            <span>{dayOf(istDate(new Date(order.pickupAt)))}</span>
          </p>
          <p className="lede" role="status">
            {justPlaced && order.status === 'placed' ? `Order placed. ${headline(order)}` : headline(order)}
          </p>
          {reason && <p className="notice">Reason from the kitchen: {reason}</p>}
          {!offPath && <Progress order={order} />}
          {error && <Problem error={error} retry={() => void refetch()} />}
          <h2>{order.restaurant.name}</h2>
          <p>
            {order.restaurant.address}
            <br />
            <a href={`tel:${order.restaurant.phone}`}>{order.restaurant.phone}</a>
          </p>
          {order.note && <p className="muted">Your note: {order.note}</p>}
          {order.canCancel && (
            <div className="actions">
              <button
                type="button"
                className="button button-quiet"
                onClick={() => {
                  cancel.reset();
                  setConfirming(true);
                }}
              >
                Cancel order
              </button>
              <span className="small">Possible until {CANCEL_CUTOFF_MINUTES} minutes before pickup, unless cooking has started.</span>
            </div>
          )}
        </div>
        <section className="ticket" aria-label="Receipt">
          <h2>{order.number}</h2>
          <BillLines lines={order.lines} />
          <Bill bill={order.bill} deposit={order.depositStatus} />
          <p className="small">Placed {dayAndTime(order.createdAt)}. No money moves in this demo.</p>
        </section>
      </div>
      {confirming && (
        <Confirm
          title="Cancel this order?"
          action="Cancel order"
          danger
          busy={cancel.isPending}
          error={cancel.error}
          onClose={() => setConfirming(false)}
          onConfirm={() => cancel.mutate(undefined, { onSuccess: () => setConfirming(false) })}
        >
          <p>
            {order.restaurant.name} will be told not to prepare it, and the simulated deposit of {rupees(order.bill.deposit)} will be marked as
            returned.
          </p>
        </Confirm>
      )}
    </>
  );
}

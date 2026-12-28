import type { MenuItem, RestaurantDetail } from '@pof/shared';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { isCode } from '../api/client.ts';
import { useKitchen, useMe } from '../api/hooks.ts';
import { Confirm, DietMark, Empty, Loading, PageTitle, Problem, Stepper } from '../components/ui.tsx';
import { countOf, reconcile, setCart, subtotalOf, useCart, withQuantity, type Cart } from '../lib/cart.ts';
import { dayAndTime, hoursText, istDate, rupees } from '../lib/format.ts';

const sectionId = (name: string) => `section-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

function Item({ item, quantity, open, onChange }: { item: MenuItem; quantity: number; open: boolean; onChange: (quantity: number) => void }) {
  const soldOut = !item.available || item.stock === 0;
  return (
    <li className={`item ${soldOut ? 'item-out' : ''}`}>
      <DietMark diet={item.diet} />
      <div className="item-text">
        <h3>{item.name}</h3>
        {item.description && <p>{item.description}</p>}
        {!soldOut && item.stock !== null && item.stock <= 10 && <p className="item-few">{item.stock} left</p>}
      </div>
      <span className="item-price">{rupees(item.price)}</span>
      <div className="item-action">
        {soldOut ? (
          <span className="muted">Sold out</span>
        ) : !open ? null : quantity > 0 ? (
          <Stepper name={item.name} quantity={quantity} max={item.stock} onChange={onChange} />
        ) : (
          <button type="button" className="button button-add" onClick={() => onChange(1)} aria-label={`Add ${item.name}`}>
            Add
          </button>
        )}
      </div>
    </li>
  );
}

function Ticket({ cart, kitchen }: { cart: Cart; kitchen: RestaurantDetail }) {
  return (
    <aside className="ticket" aria-label="Your ticket">
      <h2>Your ticket</h2>
      {cart.lines.length === 0 ? (
        <p className="muted">Add something from the menu to start.</p>
      ) : (
        <>
          <ul className="bill-lines">
            {cart.lines.map((l) => (
              <li key={l.itemId}>
                <span className="qty">{l.quantity} ×</span>
                <span>{l.name}</span>
                <span className="amount">{rupees(l.price * l.quantity)}</span>
              </li>
            ))}
          </ul>
          <p className="ticket-sum">
            <span>Before tax</span>
            <strong>{rupees(subtotalOf(cart))}</strong>
          </p>
          <Link className="button button-wide" to="/checkout">
            Choose a pickup time
          </Link>
        </>
      )}
      {kitchen.nextPickupAt && (
        <p className="ticket-next">
          Earliest pickup <strong>{dayAndTime(kitchen.nextPickupAt)}</strong>
        </p>
      )}
    </aside>
  );
}

export default function Kitchen() {
  const { slug = '' } = useParams();
  const { data: kitchen, error, isPending, refetch } = useKitchen(slug);
  const { data: me } = useMe();
  const cart = useCart();
  const [vegOnly, setVegOnly] = useState(false);
  const [replacing, setReplacing] = useState<MenuItem | null>(null);
  const mine = cart.restaurant?.slug === slug;

  useEffect(() => {
    if (kitchen && mine) setCart(reconcile(cart, kitchen.menu));
  }, [kitchen, mine, cart]);

  if (isPending) return <Loading what="the menu" />;
  if (!kitchen) {
    return isCode(error, 'NOT_FOUND', 'VALIDATION_FAILED') ? (
      <>
        <PageTitle title="Kitchen not found" />
        <Empty title="It may have closed or moved.">
          <Link className="button" to="/">
            See the kitchens
          </Link>
        </Empty>
      </>
    ) : (
      <Problem error={error} retry={() => void refetch()} />
    );
  }

  const change = (item: MenuItem, quantity: number) => {
    if (!mine && cart.lines.length) setReplacing(item);
    else setCart(withQuantity(cart, kitchen, item, quantity));
  };
  const shown = kitchen.menu.filter((item) => !vegOnly || item.diet === 'veg');
  const sections = [...new Set(shown.map((item) => item.section))];
  const canOrder = kitchen.acceptingOrders && (!me || me.role === 'customer');
  const today = kitchen.hours[new Date(`${istDate(new Date())}T00:00:00Z`).getUTCDay()];
  const count = mine ? countOf(cart) : 0;

  return (
    <>
      <div className="kitchen-head">
        <Link to="/" className="back">
          All kitchens
        </Link>
        <PageTitle title={kitchen.name} />
        <p className="lede">{kitchen.description}</p>
        <p className="muted">
          {kitchen.address}. Open today: {hoursText(today)}.
        </p>
        {!kitchen.acceptingOrders && <p className="notice">This kitchen has paused new orders. You can still read the menu.</p>}
        {me && me.role !== 'customer' && (
          <p className="notice">You are signed in as {me.role === 'admin' ? 'an admin' : 'kitchen staff'}. Use a customer account to order.</p>
        )}
      </div>
      <div className="kitchen">
        <div>
          {kitchen.menu.length === 0 ? (
            <Empty title="The menu is not up yet." />
          ) : (
            <>
              <div className="menu-tools">
                <nav aria-label="Menu sections">
                  {sections.map((name) => (
                    <a key={name} href={`#${sectionId(name)}`}>
                      {name}
                    </a>
                  ))}
                </nav>
                <label className="check">
                  <input type="checkbox" checked={vegOnly} onChange={(e) => setVegOnly(e.target.checked)} />
                  Vegetarian only
                </label>
              </div>
              {sections.length === 0 && <Empty title="Nothing vegetarian on this menu." />}
              {sections.map((name) => (
                <section key={name} id={sectionId(name)} className="menu-section" aria-labelledby={`${sectionId(name)}-title`}>
                  <h2 id={`${sectionId(name)}-title`}>{name}</h2>
                  <ul>
                    {shown
                      .filter((item) => item.section === name)
                      .map((item) => (
                        <Item
                          key={item.id}
                          item={item}
                          open={canOrder}
                          onChange={(quantity) => change(item, quantity)}
                          quantity={mine ? (cart.lines.find((l) => l.itemId === item.id)?.quantity ?? 0) : 0}
                        />
                      ))}
                  </ul>
                </section>
              ))}
            </>
          )}
        </div>
        {canOrder && <Ticket cart={mine ? cart : { restaurant: null, lines: [] }} kitchen={kitchen} />}
      </div>
      {count > 0 && canOrder && (
        <Link to="/checkout" className="dock">
          <span>
            {count} {count === 1 ? 'item' : 'items'}
          </span>
          <strong>{rupees(subtotalOf(cart))}</strong>
          <span>Choose a time</span>
        </Link>
      )}
      {replacing && (
        <Confirm
          title="Start a new ticket?"
          action={`Order from ${kitchen.name}`}
          onClose={() => setReplacing(null)}
          onConfirm={() => {
            setCart(withQuantity(cart, kitchen, replacing, 1));
            setReplacing(null);
          }}
        >
          <p>Your ticket has food from {cart.restaurant?.name}. An order can only come from one kitchen, so this will replace it.</p>
        </Confirm>
      )}
    </>
  );
}

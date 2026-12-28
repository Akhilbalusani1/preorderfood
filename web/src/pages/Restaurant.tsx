import type { MenuItem, RestaurantDetail } from '@pof/shared';
import { MAX_PARTY } from '@pof/shared';
import { useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { isCode } from '../api/client.ts';
import { knownSummary, useMe, useRestaurant } from '../api/hooks.ts';
import { TimePicker } from '../components/TimePicker.tsx';
import { Confirm, DietMark, Empty, Icon, Loading, Marker, PageTitle, Photo, Problem, Roll, SPRING, Stepper } from '../components/ui.tsx';
import { glide } from '../lib/glide.ts';
import { cartFor, countOf, reconcile, setCart, subtotalOf, useCart, withQuantity, withVisit, type Cart } from '../lib/cart.ts';
import { dayAndTime, dishes, hoursText, openingDate, phoneText, rupees, WEEKDAYS } from '../lib/format.ts';

function Dish({ item, quantity, onChange }: { item: MenuItem; quantity: number; onChange: (quantity: number) => void }) {
  const sold = !item.available || item.stock === 0;
  return (
    <li className={`dish ${sold ? 'dish-sold' : ''} ${quantity ? 'dish-chosen' : ''}`}>
      <Photo src={item.photo} name={item.name} />
      <div className="dish-text">
        <h3>
          <DietMark diet={item.diet} /> {item.name}
        </h3>
        {item.description && <p>{item.description}</p>}
        <div className="dish-foot">
          <span className="price">{rupees(item.price)}</span>
          {!sold && item.stock !== null && item.stock <= 10 && <span className="few">{item.stock} left</span>}
          {sold ? (
            <span className="muted">Sold out</span>
          ) : (
            <AnimatePresence initial={false} mode="wait">
              {quantity ? (
                <motion.div key="stepper" initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={SPRING}>
                  <Stepper name={item.name} quantity={quantity} max={item.stock} onChange={onChange} />
                </motion.div>
              ) : (
                <motion.button
                  key="add"
                  type="button"
                  className="button add"
                  onClick={() => onChange(1)}
                  aria-label={`Add ${item.name}`}
                  whileTap={{ scale: 0.9 }}
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={SPRING}
                >
                  Add
                </motion.button>
              )}
            </AnimatePresence>
          )}
        </div>
      </div>
    </li>
  );
}

function Menu({ menu, cart, onChange }: { menu: MenuItem[]; cart: Cart; onChange: (item: MenuItem, quantity: number) => void }) {
  const [vegOnly, setVegOnly] = useState(false);
  const shown = vegOnly ? menu.filter((i) => i.diet === 'veg') : menu;
  const sections = [...new Set(shown.map((i) => i.section))];
  const [current, setCurrent] = useState('');
  const active = sections.includes(current) ? current : sections[0];

  // Marks the section being read in the bar above the menu.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const top = entries.find((e) => e.isIntersecting);
        if (top) setCurrent((top.target as HTMLElement).dataset.section ?? '');
      },
      { rootMargin: '-140px 0px -65% 0px' },
    );
    document.querySelectorAll('[data-section]').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [menu, vegOnly]);

  const index = (section: string) => `section-${menu.findIndex((i) => i.section === section)}`;
  return (
    <>
      <div className="menu-bar">
        <nav aria-label="Menu sections">
          {sections.map((s) => (
            <a
              key={s}
              href={`#${index(s)}`}
              aria-current={s === active || undefined}
              onClick={() => {
                glide();
                setCurrent(s);
              }}
            >
              <span>{s}</span>
              {s === active && <Marker id="menu-section" />}
            </a>
          ))}
        </nav>
        <label className="check">
          <input type="checkbox" checked={vegOnly} onChange={(e) => setVegOnly(e.target.checked)} />
          Veg only
        </label>
      </div>
      {sections.length === 0 && <Empty title={vegOnly ? 'No vegetarian dishes here.' : 'The menu is empty for now.'} />}
      {sections.map((section) => (
        <section key={section} id={index(section)} data-section={section} className="menu-section" aria-label={section}>
          <h2>{section}</h2>
          <ul className="dishes">
            {shown
              .filter((i) => i.section === section)
              .map((item) => (
                <Dish
                  key={item.id}
                  item={item}
                  quantity={cart.lines.find((l) => l.itemId === item.id)?.quantity ?? 0}
                  onChange={(quantity) => onChange(item, quantity)}
                />
              ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function Planner({ restaurant }: { restaurant: RestaurantDetail }) {
  const { data: me } = useMe();
  const stored = useCart();
  const cart = cartFor(stored, restaurant);
  const [replacing, setReplacing] = useState<{ next: Cart } | null>(null);
  const change = (next: Cart) => {
    // A plan with dishes from another restaurant is not thrown away without asking.
    if (stored.restaurant && stored.restaurant.id !== restaurant.id && stored.lines.length) setReplacing({ next });
    else setCart(next);
  };
  useEffect(() => {
    if (stored.restaurant?.id !== restaurant.id) return;
    const next = reconcile(stored, restaurant.menu);
    if (next !== stored) setCart(next);
  }, [stored, restaurant]);

  const count = countOf(cart);
  const own = !me || me.role === 'customer';
  const step = !cart.arrivalAt ? 'Choose a time' : count === 0 ? 'Add your dishes' : 'Review booking';
  return (
    <div className="planner">
      <div>
        <Menu menu={restaurant.menu} cart={cart} onChange={(item, quantity) => change(withQuantity(cart, item, quantity))} />
      </div>
      <aside className="visit" aria-label="Your visit" id="visit">
        <h2>Your visit</h2>
        <div className="party">
          <span>How many people?</span>
          <Stepper
            name="People"
            min={1}
            max={MAX_PARTY}
            quantity={cart.party}
            // A larger party may not fit at the chosen time, so it is chosen again.
            onChange={(party) => change(withVisit(cart, { party, arrivalAt: party > cart.party ? '' : cart.arrivalAt }))}
          />
        </div>
        <TimePicker
          legend="When will you arrive?"
          slug={restaurant.slug}
          dates={restaurant.arrivalDates}
          holidays={restaurant.holidays}
          firstDate={openingDate(cart.arrivalAt, restaurant)}
          party={cart.party}
          value={cart.arrivalAt}
          onChange={(arrivalAt) => change(withVisit(cart, { arrivalAt }))}
        />
        <p className="small muted">
          Food takes about {restaurant.prepMinutes} minutes, so times start from there. Your table is held for 90 minutes.
        </p>
      </aside>
      {own && (cart.arrivalAt || count > 0) && (
        <motion.div className="dock dock-plan" initial={{ y: 90 }} animate={{ y: 0 }} transition={SPRING}>
          <p>
            <strong>Table for {cart.party}</strong>
            <span>{cart.arrivalAt ? dayAndTime(cart.arrivalAt) : 'No time chosen'}</span>
            <span>
              {dishes(count)}
              {count > 0 && (
                <>
                  , <Roll value={subtotalOf(cart)}>{rupees(subtotalOf(cart))}</Roll>
                </>
              )}
            </span>
          </p>
          {step === 'Review booking' ? (
            <Link className="button button-gold" to="/book" viewTransition>
              {step}
            </Link>
          ) : (
            <a className="button button-gold" href={cart.arrivalAt ? '#section-0' : '#visit'}>
              {step}
            </a>
          )}
        </motion.div>
      )}
      {replacing && (
        <Confirm
          title={`Switch to ${restaurant.name}?`}
          action="Switch"
          onClose={() => setReplacing(null)}
          onConfirm={() => {
            setCart(replacing.next);
            setReplacing(null);
          }}
        >
          <p>You are planning a visit to {stored.restaurant?.name}. One visit can only be at one restaurant, so that plan will be cleared.</p>
        </Confirm>
      )}
    </div>
  );
}

export default function Restaurant() {
  const { slug = '' } = useParams();
  const client = useQueryClient();
  const { data, error, refetch } = useRestaurant(slug);
  const r = data ?? knownSummary(client, slug);
  if (!r && isCode(error, 'NOT_FOUND'))
    return (
      <>
        <PageTitle title="Not taking guests" />
        <Empty title="This restaurant is not on PreOrderFood right now.">
          <p>If you already have a booking there, it is still in My bookings.</p>
          <Link className="button" to="/">
            See other restaurants
          </Link>
        </Empty>
      </>
    );
  if (!r) return error ? <Problem error={error} retry={() => void refetch()} /> : <Loading what="the restaurant" />;
  return (
    <>
      <div className="cover">
        <Photo src={r.photo} name={r.name} eager />
        <div className="cover-in">
          <PageTitle title={r.name} />
          <p>
            {r.cuisine}, {r.area}
          </p>
        </div>
      </div>
      <div className="facts">
        <p>{r.description}</p>
        {data && (
          <>
            <p>
              {data.address}. <a href={`tel:${data.phone}`}>{phoneText(data.phone)}</a>
            </p>
            <details>
              <summary>
                <Icon name="clock" /> Opening hours
              </summary>
              <ul>
                {data.hours.map((day, i) => (
                  <li key={WEEKDAYS[i]}>
                    <span>{WEEKDAYS[i]}</span> {hoursText(day)}
                  </li>
                ))}
              </ul>
            </details>
          </>
        )}
      </div>
      {error && <Problem error={error} retry={() => void refetch()} />}
      {data ? <Planner key={data.id} restaurant={data} /> : !error && <Loading what="the menu" />}
    </>
  );
}

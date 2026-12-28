import type { RestaurantSummary } from '@pof/shared';
import { motion } from 'motion/react';
import { useDeferredValue, useState, type ReactNode } from 'react';
import { Link, useViewTransitionState } from 'react-router';
import { useRestaurants } from '../api/hooks.ts';
import { Convergence } from '../components/Convergence.tsx';
import { Empty, Loading, Marker, Pager, PageTitle, Photo, Problem, SPRING } from '../components/ui.tsx';
import { glide } from '../lib/glide.ts';
import { dayAndTime } from '../lib/format.ts';

const MotionLink = motion.create(Link);

function Card({ restaurant: r, index }: { restaurant: RestaurantSummary; index: number }) {
  const to = `/r/${r.slug}`;
  // Only the card being opened (or returned to) is linked with the photo on the restaurant's page.
  const opening = useViewTransitionState(to);
  return (
    <motion.li
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -40px' }}
      transition={{ ...SPRING, stiffness: 200, delay: (index % 3) * 0.07 }}
    >
      <MotionLink to={to} viewTransition className={`card ${opening ? 'card-opening' : ''}`} whileTap={{ scale: 0.98 }}>
        <Photo src={r.photo} name={r.name} eager={index < 3} />
        <span className="card-text">
          <strong>{r.name}</strong>
          <span>
            {r.cuisine}, {r.area}
          </span>
          <span className="card-next">
            {r.nextArrivalAt ? `Next free table: ${dayAndTime(r.nextArrivalAt).replace(/^To/, 'to')}` : 'No free tables right now'}
          </span>
        </span>
      </MotionLink>
    </motion.li>
  );
}

const Chip = ({ on, onPick, children }: { on: boolean; onPick: () => void; children: ReactNode }) => (
  <button type="button" aria-pressed={on} onClick={onPick}>
    <span>{children}</span>
    {on && <Marker id="cuisine" />}
  </button>
);

export default function Home() {
  const [q, setQ] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, isPending, refetch } = useRestaurants(useDeferredValue(q.trim()), cuisine, page);
  const search = (change: () => void) => {
    change();
    setPage(1);
  };
  return (
    <>
      <section className="hero">
        <Photo src="/photos/hero.webp" name="" eager />
        <div className="hero-in">
          <PageTitle title="Your food is ready when you sit down" />
          <p>Book a table and order ahead in one go. The kitchen cooks to your arrival time.</p>
          <div className="meet">
            <Convergence guest={1} kitchen={1} met />
            <p className="meet-guest">
              <strong>You</strong> are on the way
            </p>
            <p className="meet-kitchen">
              <strong>The kitchen</strong> starts cooking
            </p>
          </div>
          <a className="button button-gold" href="#restaurants" onClick={glide}>
            Find a table
          </a>
        </div>
      </section>
      <section id="restaurants" aria-labelledby="restaurants-title">
        <div className="find">
          <h2 id="restaurants-title">Where are you eating?</h2>
          <input
            type="search"
            aria-label="Search restaurants"
            placeholder="Name, cuisine or area"
            value={q}
            maxLength={60}
            onChange={(e) => search(() => setQ(e.target.value))}
          />
        </div>
        {!!data?.meta.cuisines.length && (
          <div className="chips" role="group" aria-label="Cuisine">
            <Chip on={cuisine === ''} onPick={() => search(() => setCuisine(''))}>
              All
            </Chip>
            {data.meta.cuisines.map((c) => (
              <Chip key={c} on={cuisine === c} onPick={() => search(() => setCuisine(c))}>
                {c}
              </Chip>
            ))}
          </div>
        )}
        {isPending ? (
          <Loading what="restaurants" />
        ) : !data ? (
          <Problem error={error} retry={() => void refetch()} />
        ) : (
          <>
            <p className="sr" role="status">
              {data.meta.total} restaurants
            </p>
            {error && <Problem error={error} retry={() => void refetch()} />}
            {data.data.length ? (
              <ul className="cards">
                {data.data.map((r, i) => (
                  <Card key={r.id} restaurant={r} index={i} />
                ))}
              </ul>
            ) : (
              <Empty title="No restaurant matches that.">
                <button
                  type="button"
                  className="button button-quiet"
                  onClick={() =>
                    search(() => {
                      setQ('');
                      setCuisine('');
                    })
                  }
                >
                  Clear the search
                </button>
              </Empty>
            )}
            <Pager meta={data.meta} onPage={setPage} />
          </>
        )}
      </section>
      <section className="invite">
        <div>
          <h2>Do you run a restaurant?</h2>
          <p>Fill tables with guests whose orders you already know. We check your details, then you are live.</p>
        </div>
        <Link className="button button-gold" to="/join" viewTransition>
          Add your restaurant
        </Link>
      </section>
    </>
  );
}

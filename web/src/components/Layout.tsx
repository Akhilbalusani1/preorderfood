import type { Me, Role } from '@pof/shared';
import { AnimatePresence, motion } from 'motion/react';
import { Suspense, type ComponentProps, type ReactNode } from 'react';
import { Link, Navigate, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { useMe, useMyBookings } from '../api/hooks.ts';
import { useLive } from '../api/live.ts';
import { countOf, useCart } from '../lib/cart.ts';
import { dismiss, useToasts } from '../lib/toast.ts';
import { Empty, Icon, Loading, Marker, PageTitle, Problem, Roll, SPRING } from './ui.tsx';

interface Entry {
  to: string;
  label: string;
  icon: ComponentProps<typeof Icon>['name'];
  end?: boolean;
  badge?: number;
}
function entriesFor(me: Me | null | undefined, unread: number): Entry[] {
  const browse: Entry = { to: '/', label: 'Restaurants', icon: 'plate', end: true };
  const account: Entry = { to: '/account', label: 'Account', icon: 'person' };
  if (me?.role === 'admin')
    return [{ to: '/admin', label: 'Admin', icon: 'shield' }, { to: '/manage', label: 'Dashboards', icon: 'shop' }, browse, account];
  if (me?.role === 'restaurant') return [{ to: '/manage', label: 'My restaurant', icon: 'shop' }, browse, account];
  if (me) return [browse, { to: '/bookings', label: 'My bookings', icon: 'calendar', badge: unread }, account];
  return [browse, { to: '/join', label: 'Add your restaurant', icon: 'shop' }, { to: '/sign-in', label: 'Sign in', icon: 'person' }];
}

function Toasts() {
  const toasts = useToasts();
  return (
    <div className="toasts" role="status">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            className="toast"
            initial={{ opacity: 0, y: -24, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={SPRING}
          >
            {t.to ? (
              <Link to={t.to} onClick={() => dismiss(t.id)}>
                {t.text}
              </Link>
            ) : (
              <span>{t.text}</span>
            )}
            <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss">
              ×
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function Layout() {
  const { data: me } = useMe();
  useLive(me);
  const { pathname } = useLocation();
  const cart = useCart();
  const count = countOf(cart);
  const { data: bookings } = useMyBookings('active', 1, me?.role === 'customer');
  const unread = me?.role === 'customer' ? (bookings?.data.reduce((sum, b) => sum + b.unread, 0) ?? 0) : 0;
  const planning =
    count > 0 && cart.restaurant && pathname !== '/book' && pathname !== `/r/${cart.restaurant.slug}` && (!me || me.role === 'customer');
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="top">
        <div className="top-in">
          <Link to="/" className="brand" viewTransition>
            PreOrderFood
          </Link>
          <nav aria-label="Main">
            {entriesFor(me, unread).map((e) => (
              <NavLink key={e.to} to={e.to} end={e.end} viewTransition>
                {({ isActive }) => (
                  <>
                    <Icon name={e.icon} />
                    <span>{e.label}</span>
                    {!!e.badge && (
                      <span className="badge">
                        {e.badge}
                        <span className="sr"> unread</span>
                      </span>
                    )}
                    {isActive && <Marker id="main-nav" />}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        <Suspense fallback={<Loading what="page" />}>
          <Outlet />
        </Suspense>
      </main>
      <footer className="foot">
        <p>PreOrderFood is a demonstration: the restaurants are fictional and no money moves. All times are India Standard Time.</p>
        <p>
          <Link to="/join">Add your restaurant</Link>
          <Link to="/credits">Photo credits</Link>
        </p>
      </footer>
      <AnimatePresence>
        {planning && (
          <motion.div
            className="dock"
            initial={{ y: 90, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 90, opacity: 0 }}
            transition={SPRING}
          >
            <Link to="/book" viewTransition>
              <span>Finish booking {cart.restaurant!.name}</span>
              <Roll value={count} />
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
      <Toasts />
      {/* Pages opened by address all share the key "default", so the path keeps their positions apart. */}
      <ScrollRestoration getKey={(location) => location.pathname + location.key} />
    </>
  );
}

/** Convenience only: the server checks every request itself. */
export function Only({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { data: me, isPending, error, refetch } = useMe();
  const location = useLocation();
  if (isPending) return <Loading what="your account" />;
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!me) return <Navigate to={`/sign-in?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (!roles.includes(me.role)) {
    return (
      <>
        <PageTitle title="Not available" />
        <Empty title="This page is for a different kind of account.">
          <Link className="button" to="/">
            See the restaurants
          </Link>
        </Empty>
      </>
    );
  }
  return children;
}

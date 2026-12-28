import type { Role } from '@pof/shared';
import type { ReactNode } from 'react';
import { Suspense } from 'react';
import { Link, Navigate, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { useMe } from '../api/hooks.ts';
import { countOf, useCart } from '../lib/cart.ts';
import { Empty, Loading, PageTitle, Problem } from './ui.tsx';

export function Layout() {
  const { data: me } = useMe();
  const count = countOf(useCart());
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="top">
        <div className="top-in">
          <Link to="/" className="brand">
            PreOrderFood
          </Link>
          <nav aria-label="Main">
            <NavLink to="/" end>
              Kitchens
            </NavLink>
            {me?.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
            {(me?.role === 'staff' || me?.role === 'admin') && <NavLink to="/kitchen">Orders desk</NavLink>}
            {me?.role === 'customer' && <NavLink to="/orders">My orders</NavLink>}
            {me ? <NavLink to="/account">Account</NavLink> : <NavLink to="/sign-in">Sign in</NavLink>}
            {(!me || me.role === 'customer') && (
              <NavLink to="/checkout" className="ticket-link">
                Ticket
                <span className="count" key={count}>
                  {count}
                  <span className="sr"> items</span>
                </span>
              </NavLink>
            )}
          </nav>
        </div>
      </header>
      <section className="demo-strip" aria-label="About this demo">
        Demo: fictional kitchens, no real money.
      </section>
      <main id="main" tabIndex={-1}>
        <Suspense fallback={<Loading what="page" />}>
          <Outlet />
        </Suspense>
      </main>
      <footer className="foot">
        <p>PreOrderFood is a demonstration. Orders are not cooked, deposits are simulated, and all times are India Standard Time.</p>
      </footer>
      <ScrollRestoration />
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
            See the kitchens
          </Link>
        </Empty>
      </>
    );
  }
  return children;
}

import '@fontsource-variable/anek-latin/standard.css';
import './styles.css';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import { lazy, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Link, RouterProvider } from 'react-router';
import { ApiError, isCode } from './api/client.ts';
import { Layout, Only } from './components/Layout.tsx';
import { Empty, PageTitle } from './components/ui.tsx';
import { Account, SignIn } from './pages/Account.tsx';
import Book from './pages/Book.tsx';
import { BookingList, BookingPage } from './pages/Bookings.tsx';
import Home from './pages/Home.tsx';
import Restaurant from './pages/Restaurant.tsx';

const Manage = lazy(() => import('./pages/Manage.tsx'));
const Join = lazy(() => import('./pages/Join.tsx'));
const Credits = lazy(() => import('./pages/Credits.tsx'));
const Admin = lazy(() => import('./pages/Admin.tsx'));

// When a session ends mid-visit, forget the account; protected pages then ask for sign-in and return.
const onError = (error: Error) => {
  if (isCode(error, 'NOT_SIGNED_IN')) client.setQueryData(['me'], null);
};
const client: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError }),
  mutationCache: new MutationCache({ onError }),
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      networkMode: 'always',
      refetchOnReconnect: true,
      // Retry only what might heal by itself, with the library's exponential backoff.
      retry: (count, error) => count < 2 && error instanceof ApiError && ['OFFLINE', 'TIMEOUT', 'UNAVAILABLE'].includes(error.code),
    },
    mutations: { networkMode: 'always' },
  },
});

const Missing = () => (
  <>
    <PageTitle title="Page not found" />
    <Empty title="That address does not lead anywhere.">
      <Link className="button" to="/">
        See the restaurants
      </Link>
    </Empty>
  </>
);
const Crash = () => (
  <main id="main">
    <PageTitle title="Something broke" />
    <Empty title="This page hit an unexpected problem.">
      <a className="button" href="/">
        Start again
      </a>
    </Empty>
  </main>
);

const router = createBrowserRouter([
  {
    element: <Layout />,
    errorElement: <Crash />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/r/:slug', element: <Restaurant /> },
      { path: '/book', element: <Book /> },
      { path: '/sign-in', element: <SignIn mode="sign-in" /> },
      { path: '/join', element: <Join /> },
      { path: '/credits', element: <Credits /> },
      { path: '/register', element: <SignIn mode="register" /> },
      {
        path: '/bookings',
        element: (
          <Only roles={['customer', 'restaurant', 'admin']}>
            <BookingList />
          </Only>
        ),
      },
      {
        path: '/bookings/:id',
        element: (
          <Only roles={['customer', 'restaurant', 'admin']}>
            <BookingPage />
          </Only>
        ),
      },
      {
        path: '/account',
        element: (
          <Only roles={['customer', 'restaurant', 'admin']}>
            <Account />
          </Only>
        ),
      },
      {
        path: '/manage/:rid?/:tab?',
        element: (
          <Only roles={['restaurant', 'admin']}>
            <Manage />
          </Only>
        ),
      },
      {
        path: '/admin/:tab?',
        element: (
          <Only roles={['admin']}>
            <Admin />
          </Only>
        ),
      },
      { path: '*', element: <Missing /> },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <MotionConfig reducedMotion="user">
        <RouterProvider router={router} />
      </MotionConfig>
    </QueryClientProvider>
  </StrictMode>,
);

import '@fontsource-variable/archivo/standard.css';
import './styles.css';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Link, RouterProvider } from 'react-router';
import { ApiError, isCode } from './api/client.ts';
import { Layout, Only } from './components/Layout.tsx';
import { Empty, PageTitle } from './components/ui.tsx';
import { Account, SignIn } from './pages/Account.tsx';
import Checkout from './pages/Checkout.tsx';
import Home from './pages/Home.tsx';
import Kitchen from './pages/Kitchen.tsx';
import { OrderList, OrderPage } from './pages/Orders.tsx';

const Desk = lazy(() => import('./pages/Desk.tsx'));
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
        See the kitchens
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
      { path: '/k/:slug', element: <Kitchen /> },
      { path: '/checkout', element: <Checkout /> },
      { path: '/sign-in', element: <SignIn mode="sign-in" /> },
      { path: '/register', element: <SignIn mode="register" /> },
      {
        path: '/orders',
        element: (
          <Only roles={['customer', 'staff', 'admin']}>
            <OrderList />
          </Only>
        ),
      },
      {
        path: '/orders/:id',
        element: (
          <Only roles={['customer', 'staff', 'admin']}>
            <OrderPage />
          </Only>
        ),
      },
      {
        path: '/account',
        element: (
          <Only roles={['customer', 'staff', 'admin']}>
            <Account />
          </Only>
        ),
      },
      {
        path: '/kitchen/:rid?/:tab?',
        element: (
          <Only roles={['staff', 'admin']}>
            <Desk />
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
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);

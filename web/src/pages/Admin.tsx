import type { RestaurantStatus } from '@pof/shared';
import { RESTAURANT_STATUSES } from '@pof/shared';
import { AnimatePresence, motion } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { Link, NavLink, useParams } from 'react-router';
import {
  useAccounts,
  useActivity,
  useAddPerson,
  useAdminRestaurants,
  useAdminUpdate,
  useAllBookings,
  useBlock,
  useEmails,
  useOverview,
  useRemovePerson,
  useResend,
  useReview,
  type AdminRestaurant,
} from '../api/hooks.ts';
import { BookingTable } from '../components/BookingTable.tsx';
import { DetailsForm } from '../components/DetailsForm.tsx';
import { Confirm, Dialog, Empty, Field, Loading, Marker, Pager, PageTitle, Photo, Problem, Roll, SPRING } from '../components/ui.tsx';
import { dayAndTime, phoneText, REVIEW_LABEL } from '../lib/format.ts';

const Facts = ({ rows }: { rows: [string, ReactNode][] }) => (
  <dl className="facts-list">
    {rows.map(([name, value]) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
);

/* ---------- Sign-up requests ---------- */

function Request({ restaurant: r }: { restaurant: AdminRestaurant }) {
  const review = useReview(r.id);
  const [open, setOpen] = useState<'decline' | 'edit' | null>(null);
  const owner = r.people[0];
  return (
    <motion.li
      layout
      className="request"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: 80 }}
      transition={SPRING}
    >
      <Photo src={r.photo} name={r.name} />
      <div>
        <h2>{r.name}</h2>
        <p>{r.description || 'No description given.'}</p>
        <Facts
          rows={[
            ['Cuisine', r.cuisine],
            ['Address', `${r.address}, ${r.area}`],
            ['Phone', <a href={`tel:${r.phone}`}>{phoneText(r.phone)}</a>],
            ['Seats', r.seats],
            ['FSSAI licence', r.licence || 'Not given'],
            ['Asked', dayAndTime(r.createdAt)],
            ...(owner
              ? ([
                  ['Owner', owner.name],
                  ['Owner email', owner.email],
                  ['Owner phone', <a href={`tel:${owner.phone}`}>{phoneText(owner.phone)}</a>],
                ] as [string, ReactNode][])
              : []),
          ]}
        />
        {review.error && open !== 'decline' && <Problem error={review.error} />}
        <div className="actions">
          <button
            type="button"
            className="button"
            disabled={review.isPending}
            onClick={() => review.mutate({ decision: 'approve', note: '' })}
            aria-label={`Accept ${r.name}`}
          >
            {review.isPending && open !== 'decline' ? 'Accepting…' : 'Accept'}
          </button>
          <button
            type="button"
            className="button button-quiet"
            onClick={() => {
              review.reset();
              setOpen('decline');
            }}
            aria-label={`Decline ${r.name}`}
          >
            Decline
          </button>
          <button type="button" className="link" onClick={() => setOpen('edit')} aria-label={`Edit ${r.name}`}>
            Edit details
          </button>
          <Link to={`/manage/${r.id}/menu`}>See menu</Link>
        </div>
      </div>
      {open === 'decline' && (
        <Confirm
          title={`Decline ${r.name}?`}
          action="Decline"
          danger
          reason="What should they change? This is emailed to the owner"
          busy={review.isPending}
          error={review.error}
          onClose={() => setOpen(null)}
          onConfirm={(note) => review.mutate({ decision: 'decline', note }, { onSuccess: () => setOpen(null) })}
        >
          <p>They can correct their details and send them again.</p>
        </Confirm>
      )}
      {open === 'edit' && (
        <Dialog title={`Edit ${r.name}`} wide onClose={() => setOpen(null)}>
          <DetailsForm restaurant={r} admin onSaved={() => setOpen(null)} />
        </Dialog>
      )}
    </motion.li>
  );
}

function RequestsTab() {
  const [page, setPage] = useState(1);
  const { data, error, isPending, refetch } = useAdminRestaurants('pending', page);
  if (isPending) return <Loading what="requests" />;
  if (!data) return <Problem error={error} retry={() => void refetch()} />;
  return (
    <>
      {data.data.length === 0 && (
        <Empty title="Nobody is waiting.">
          <p>New restaurant sign-ups appear here and arrive by email.</p>
        </Empty>
      )}
      <ul className="requests">
        <AnimatePresence initial={false}>
          {data.data.map((r) => (
            <Request key={r.id} restaurant={r} />
          ))}
        </AnimatePresence>
      </ul>
      <Pager meta={data.meta} onPage={setPage} />
    </>
  );
}

/* ---------- Restaurants ---------- */

function PeopleDialog({ restaurant: r, onClose }: { restaurant: AdminRestaurant; onClose: () => void }) {
  const add = useAddPerson(r.id);
  const remove = useRemovePerson(r.id);
  const [email, setEmail] = useState('');
  return (
    <Dialog title={`Who runs ${r.name}`} onClose={onClose}>
      {remove.error && <Problem error={remove.error} />}
      {r.people.length === 0 && <p>Nobody yet.</p>}
      <ul className="people">
        {r.people.map((p) => (
          <li key={p.id}>
            <span>
              {p.name}
              <small>{p.email}</small>
            </span>
            <button
              type="button"
              className="link link-bad"
              disabled={remove.isPending}
              onClick={() => remove.mutate(p.id)}
              aria-label={`Remove ${p.name}`}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate(email, { onSuccess: () => setEmail('') });
        }}
      >
        <Field
          label="Add someone by email"
          type="email"
          value={email}
          required
          hint="They need an account first."
          onChange={(e) => setEmail(e.target.value)}
        />
        {add.error && <Problem error={add.error} />}
        <button className="button" disabled={add.isPending}>
          Add
        </button>
      </form>
    </Dialog>
  );
}

function Row({ restaurant: r }: { restaurant: AdminRestaurant }) {
  const update = useAdminUpdate(r.id);
  const [open, setOpen] = useState<'edit' | 'people' | 'suspend' | null>(null);
  const suspended = r.status === 'suspended';
  return (
    <li className="row">
      <Photo src={r.photo} name={r.name} />
      <div>
        <h2>{r.name}</h2>
        <p className="muted">
          {r.cuisine}, {r.area}
        </p>
        <span className={`state review-${r.status}`}>{r.status === 'approved' && !r.visible ? 'Hidden by its owner' : REVIEW_LABEL[r.status]}</span>
      </div>
      <div className="row-actions">
        <Link to={`/manage/${r.id}/bookings`} aria-label={`Open ${r.name}`}>
          Open dashboard
        </Link>
        <button type="button" className="link" onClick={() => setOpen('edit')} aria-label={`Edit ${r.name}`}>
          Edit
        </button>
        <button type="button" className="link" onClick={() => setOpen('people')} aria-label={`People at ${r.name}`}>
          People
        </button>
        {(r.status === 'approved' || suspended) && (
          <button
            type="button"
            className={`link ${suspended ? '' : 'link-bad'}`}
            onClick={() => {
              update.reset();
              if (suspended) update.mutate({ suspended: false });
              else setOpen('suspend');
            }}
            aria-label={`${suspended ? 'Restore' : 'Suspend'} ${r.name}`}
          >
            {suspended ? 'Restore' : 'Suspend'}
          </button>
        )}
      </div>
      {update.error && !open && <Problem error={update.error} />}
      {open === 'edit' && (
        <Dialog title={`Edit ${r.name}`} wide onClose={() => setOpen(null)}>
          <DetailsForm restaurant={r} admin onSaved={() => setOpen(null)} />
        </Dialog>
      )}
      {open === 'people' && <PeopleDialog restaurant={r} onClose={() => setOpen(null)} />}
      {open === 'suspend' && (
        <Confirm
          title={`Suspend ${r.name}?`}
          action="Suspend"
          danger
          busy={update.isPending}
          error={update.error}
          onClose={() => setOpen(null)}
          onConfirm={() => update.mutate({ suspended: true }, { onSuccess: () => setOpen(null) })}
        >
          <p>Customers stop seeing it at once. Bookings already made stay with the restaurant. Only an admin can restore it.</p>
        </Confirm>
      )}
    </li>
  );
}

function RestaurantsTab() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<RestaurantStatus | ''>('');
  const { data, error, isPending, refetch } = useAdminRestaurants(status, page);
  return (
    <>
      <div className="chips" role="group" aria-label="Status">
        {(['', ...RESTAURANT_STATUSES] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={s === status}
            onClick={() => {
              setStatus(s);
              setPage(1);
            }}
          >
            <span>{s ? REVIEW_LABEL[s] : 'All'}</span>
            {s === status && <Marker id="admin-status" />}
          </button>
        ))}
      </div>
      {isPending ? (
        <Loading what="restaurants" />
      ) : !data ? (
        <Problem error={error} retry={() => void refetch()} />
      ) : (
        <>
          {data.data.length === 0 && <Empty title="None with this status." />}
          <ul className="rows">
            {data.data.map((r) => (
              <Row key={r.id} restaurant={r} />
            ))}
          </ul>
          <Pager meta={data.meta} onPage={setPage} />
        </>
      )}
    </>
  );
}

/* ---------- Lists ---------- */

function BookingsTab() {
  const [page, setPage] = useState(1);
  const [view, setView] = useState<'active' | 'past'>('active');
  const { data, error, isPending, refetch } = useAllBookings(view, page);
  return (
    <>
      <div className="chips" role="group" aria-label="Which bookings">
        {(['active', 'past'] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={v === view}
            onClick={() => {
              setView(v);
              setPage(1);
            }}
          >
            <span>{v === 'active' ? 'Coming up' : 'Past'}</span>
            {v === view && <Marker id="admin-bookings" />}
          </button>
        ))}
      </div>
      {isPending ? (
        <Loading what="bookings" />
      ) : !data ? (
        <Problem error={error} retry={() => void refetch()} />
      ) : data.data.length ? (
        <>
          <BookingTable bookings={data.data} label="Bookings" showRestaurant />
          <Pager meta={data.meta} onPage={setPage} />
        </>
      ) : (
        <Empty title="No bookings here." />
      )}
    </>
  );
}

const ROLE = { customer: 'Customer', restaurant: 'Restaurant', admin: 'Admin' };
function AccountsTab() {
  const [page, setPage] = useState(1);
  const { data, error, isPending, refetch } = useAccounts(page);
  const block = useBlock();
  if (isPending) return <Loading what="accounts" />;
  if (!data) return <Problem error={error} retry={() => void refetch()} />;
  return (
    <>
      {block.error && <Problem error={block.error} />}
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Accounts">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Phone</th>
              <th>Type</th>
              <th>Joined</th>
              <th>Access</th>
            </tr>
          </thead>
          <tbody>
            {data.data.map((a) => (
              <tr key={a.id}>
                <td>{a.name}</td>
                <td>{a.email}</td>
                <td>{a.phone}</td>
                <td>{ROLE[a.role]}</td>
                <td>{dayAndTime(a.createdAt)}</td>
                <td>
                  {a.role !== 'admin' && (
                    <button
                      type="button"
                      className={`link ${a.blocked ? '' : 'link-bad'}`}
                      disabled={block.isPending}
                      onClick={() => block.mutate({ id: a.id, blocked: !a.blocked })}
                      aria-label={`${a.blocked ? 'Unblock' : 'Block'} ${a.name}`}
                    >
                      {a.blocked ? 'Blocked. Unblock' : 'Block'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager meta={data.meta} onPage={setPage} />
    </>
  );
}

const MAIL_STATE = { sent: 'Sent', kept: 'Kept here only', failed: 'Not delivered', sending: 'Sending' };
function EmailsTab() {
  const [page, setPage] = useState(1);
  const { data, error, isPending, refetch } = useEmails(page);
  const resend = useResend();
  if (isPending) return <Loading what="emails" />;
  if (!data) return <Problem error={error} retry={() => void refetch()} />;
  return (
    <>
      <p className="notice">
        {data.meta.delivering
          ? 'Emails are being sent. Copies are kept here. Demo addresses cannot receive any.'
          : 'No mail server is set up, so emails are kept here and not sent. Add SMTP_URL and MAIL_FROM to the .env file to send them.'}
      </p>
      {resend.error && <Problem error={resend.error} />}
      {data.data.length === 0 && <Empty title="No emails yet." />}
      <ul className="emails">
        {data.data.map((m) => (
          <li key={m.id}>
            <details>
              <summary>
                <strong>{m.subject}</strong>
                <span className="muted">
                  To {m.to}, {dayAndTime(m.at)}
                </span>
                <span className={`state mail-${m.state}`}>{MAIL_STATE[m.state]}</span>
              </summary>
              <pre>{m.body}</pre>
              {data.meta.delivering && (m.state === 'failed' || m.state === 'kept') && (
                <button type="button" className="button button-quiet" disabled={resend.isPending} onClick={() => resend.mutate(m.id)}>
                  Send again
                </button>
              )}
            </details>
          </li>
        ))}
      </ul>
      <Pager meta={data.meta} onPage={setPage} />
    </>
  );
}

function ActivityTab() {
  const [page, setPage] = useState(1);
  const { data, error, isPending, refetch } = useActivity(page);
  if (isPending) return <Loading what="activity" />;
  if (!data) return <Problem error={error} retry={() => void refetch()} />;
  if (!data.data.length) return <Empty title="Nothing has been changed yet." />;
  return (
    <>
      <ul className="activity">
        {data.data.map((e) => (
          <li key={e.id}>
            <time dateTime={e.at}>{dayAndTime(e.at)}</time>
            <span>
              <strong>{e.actor}</strong> {e.detail}
            </span>
            <code>{e.action}</code>
          </li>
        ))}
      </ul>
      <Pager meta={data.meta} onPage={setPage} />
    </>
  );
}

const TABS = [
  ['requests', 'Requests', RequestsTab],
  ['restaurants', 'Restaurants', RestaurantsTab],
  ['bookings', 'Bookings', BookingsTab],
  ['accounts', 'Accounts', AccountsTab],
  ['emails', 'Emails', EmailsTab],
  ['activity', 'Activity', ActivityTab],
] as const;

export default function Admin() {
  const { tab = 'requests' } = useParams();
  const { data: overview } = useOverview();
  const [key, , Tab] = TABS.find(([name]) => name === tab) ?? TABS[0];
  return (
    <>
      <PageTitle title="Admin" />
      {overview && (
        <dl className="numbers">
          {(
            [
              ['Waiting for approval', overview.pending],
              ['Live restaurants', overview.live],
              ['Hidden by owners', overview.hidden],
              ['Bookings coming up', overview.activeBookings],
              ['Customers', overview.guests],
            ] as const
          ).map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <Roll value={value} />
              </dd>
            </div>
          ))}
        </dl>
      )}
      <nav className="tabs" aria-label="Admin">
        {TABS.map(([name, label]) => (
          <NavLink key={name} to={`/admin/${name}`} aria-current={name === key ? 'page' : undefined}>
            <span>{label}</span>
            {name === 'requests' && !!overview?.pending && <span className="badge">{overview.pending}</span>}
            {name === key && <Marker id="admin-tab" />}
          </NavLink>
        ))}
      </nav>
      <motion.div key={key} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
        <Tab />
      </motion.div>
    </>
  );
}

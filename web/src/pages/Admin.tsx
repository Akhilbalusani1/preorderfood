import type { StaffMember, StaffRestaurant } from '@pof/shared';
import { useState, type FormEvent } from 'react';
import { Link, NavLink, useParams } from 'react-router';
import { fieldsOf } from '../api/client.ts';
import { useActivity, useAdminKitchens, useAssignStaff, useCreateKitchen, useKitchenStaff, useRemoveStaff, useUpdateKitchen } from '../api/hooks.ts';
import { Confirm, Dialog, Empty, Field, Loading, Pager, PageTitle, Problem } from '../components/ui.tsx';
import { dayAndTime } from '../lib/format.ts';

const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);

function KitchenForm({ kitchen, onClose }: { kitchen: StaffRestaurant | null; onClose: () => void }) {
  const create = useCreateKitchen();
  const update = useUpdateKitchen(kitchen?.id ?? '');
  const { error, isPending } = kitchen ? update : create;
  const fields = fieldsOf(error);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const v = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    const body = {
      name: v.name!,
      cuisine: v.cuisine!,
      area: v.area!,
      address: v.address!,
      phone: v.phone!,
      description: v.description!,
      taxRateBps: Math.round(Number(v.tax) * 100),
    };
    if (kitchen) update.mutate(body, { onSuccess: onClose });
    else create.mutate({ ...body, slug: slugify(body.name) }, { onSuccess: onClose });
  };
  return (
    <Dialog title={kitchen ? `Edit ${kitchen.name}` : 'Add a kitchen'} onClose={onClose}>
      <form onSubmit={submit}>
        {error && <Problem error={error} />}
        <Field label="Name" name="name" defaultValue={kitchen?.name} required minLength={2} maxLength={80} error={fields.name ?? fields.slug} />
        <div className="pair">
          <Field label="Cuisine" name="cuisine" defaultValue={kitchen?.cuisine} required minLength={2} maxLength={40} error={fields.cuisine} />
          <Field label="Area" name="area" defaultValue={kitchen?.area} required minLength={2} maxLength={60} error={fields.area} />
        </div>
        <Field label="Address" name="address" defaultValue={kitchen?.address} required minLength={5} maxLength={160} error={fields.address} />
        <Field label="Description" name="description" defaultValue={kitchen?.description} maxLength={240} error={fields.description} />
        <div className="pair">
          <Field label="Mobile number" name="phone" type="tel" defaultValue={kitchen?.phone} required error={fields.phone} />
          <Field
            label="Tax, percent"
            name="tax"
            type="number"
            min={0}
            max={28}
            step="0.01"
            defaultValue={(kitchen?.taxRateBps ?? 500) / 100}
            required
            error={fields.taxRateBps}
          />
        </div>
        {!kitchen && <p className="small">New kitchens start paused. Add a menu, then resume orders from the orders desk.</p>}
        <div className="actions">
          <button className="button" disabled={isPending}>
            {isPending ? 'Saving…' : 'Save kitchen'}
          </button>
          <button type="button" className="button button-quiet" onClick={onClose}>
            Go back
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function StaffDialog({ kitchen, onClose }: { kitchen: StaffRestaurant; onClose: () => void }) {
  const { data, error, isPending, refetch } = useKitchenStaff(kitchen.id);
  const assign = useAssignStaff(kitchen.id);
  const remove = useRemoveStaff(kitchen.id);
  const [email, setEmail] = useState('');
  const [removing, setRemoving] = useState<StaffMember | null>(null);
  if (removing) {
    return (
      <Confirm
        title={`Remove ${removing.name}?`}
        action="Remove access"
        danger
        busy={remove.isPending}
        error={remove.error}
        onClose={() => setRemoving(null)}
        onConfirm={() => remove.mutate(removing.id, { onSuccess: () => setRemoving(null) })}
      >
        <p>They lose access to {kitchen.name} at once. Without another kitchen, their account becomes a customer account.</p>
      </Confirm>
    );
  }
  return (
    <Dialog title={`Staff at ${kitchen.name}`} onClose={onClose}>
      {isPending ? (
        <Loading what="staff" />
      ) : !data ? (
        <Problem error={error} retry={() => void refetch()} />
      ) : data.length === 0 ? (
        <p className="muted">Nobody yet.</p>
      ) : (
        <ul className="people">
          {data.map((p) => (
            <li key={p.id}>
              <span>
                <strong>{p.name}</strong>
                <br />
                {p.email}
              </span>
              <button
                type="button"
                className="link link-bad"
                onClick={() => {
                  remove.reset();
                  setRemoving(p);
                }}
                aria-label={`Remove ${p.name}`}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          assign.mutate(email, { onSuccess: () => setEmail('') });
        }}
      >
        {assign.error && <Problem error={assign.error} />}
        <Field
          label="Add someone by email"
          type="email"
          hint="They must already have an account."
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          error={fieldsOf(assign.error).email}
        />
        <div className="actions">
          <button className="button" disabled={assign.isPending}>
            Give access
          </button>
          <button type="button" className="button button-quiet" onClick={onClose}>
            Done
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function KitchenRow({ kitchen, onEdit, onStaff }: { kitchen: StaffRestaurant; onEdit: () => void; onStaff: () => void }) {
  const update = useUpdateKitchen(kitchen.id);
  return (
    <tr>
      <td>
        <Link to={`/kitchen/${kitchen.id}/orders`}>{kitchen.name}</Link>
        {kitchen.isSample && <span className="muted"> sample</span>}
        {update.error && <Problem error={update.error} />}
      </td>
      <td>{kitchen.area}</td>
      <td>{!kitchen.active ? 'Hidden' : kitchen.acceptingOrders ? 'Taking orders' : 'Paused'}</td>
      <td className="row-actions">
        <button type="button" className="link" onClick={onEdit} aria-label={`Edit ${kitchen.name}`}>
          Edit
        </button>
        <button type="button" className="link" onClick={onStaff} aria-label={`Staff at ${kitchen.name}`}>
          Staff
        </button>
        <button
          type="button"
          className="link"
          disabled={update.isPending}
          onClick={() => update.mutate({ active: !kitchen.active })}
          aria-label={`${kitchen.active ? 'Hide' : 'Show'} ${kitchen.name}`}
        >
          {kitchen.active ? 'Hide' : 'Show'}
        </button>
      </td>
    </tr>
  );
}

function Kitchens() {
  const [page, setPage] = useState(1);
  const { data, error, isPending, refetch } = useAdminKitchens(page);
  const [editing, setEditing] = useState<StaffRestaurant | 'new' | null>(null);
  const [staffing, setStaffing] = useState<StaffRestaurant | null>(null);
  if (isPending) return <Loading what="kitchens" />;
  if (!data) return <Problem error={error} retry={() => void refetch()} />;
  return (
    <>
      <div className="actions">
        <button type="button" className="button" onClick={() => setEditing('new')}>
          Add a kitchen
        </button>
      </div>
      {data.data.length === 0 ? (
        <Empty title="No kitchens yet." />
      ) : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Kitchens">
          <table>
            <thead>
              <tr>
                <th>Kitchen</th>
                <th>Area</th>
                <th>State</th>
                <th>
                  <span className="sr">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.data.map((k) => (
                <KitchenRow key={k.id} kitchen={k} onEdit={() => setEditing(k)} onStaff={() => setStaffing(k)} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager meta={data.meta} onPage={setPage} />
      {editing && <KitchenForm kitchen={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {staffing && <StaffDialog kitchen={staffing} onClose={() => setStaffing(null)} />}
    </>
  );
}

const ACTION: Record<string, string> = {
  'order.status': 'Order moved',
  'kitchen.settings': 'Settings changed',
  'kitchen.create': 'Kitchen added',
  'kitchen.update': 'Kitchen edited',
  'menu.add': 'Dish added',
  'menu.update': 'Dish edited',
  'menu.remove': 'Dish removed',
  'staff.assign': 'Staff added',
  'staff.remove': 'Staff removed',
};

function Activity() {
  const [page, setPage] = useState(1);
  const { data, error, isPending, refetch } = useActivity(page);
  if (isPending) return <Loading what="activity" />;
  if (!data) return <Problem error={error} retry={() => void refetch()} />;
  if (!data.data.length) return <Empty title="Nothing has happened yet." />;
  return (
    <>
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Activity">
        <table>
          <thead>
            <tr>
              <th>When</th>
              <th>Who</th>
              <th>What</th>
              <th>Detail</th>
            </tr>
          </thead>
          <tbody>
            {data.data.map((e) => (
              <tr key={e.id}>
                <td>{dayAndTime(e.at)}</td>
                <td>{e.actor}</td>
                <td>{ACTION[e.action] ?? e.action}</td>
                <td>{e.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager meta={data.meta} onPage={setPage} />
    </>
  );
}

export default function Admin() {
  const { tab } = useParams();
  return (
    <>
      <PageTitle title="Admin" />
      <nav className="tabs" aria-label="Admin">
        <NavLink to="/admin" end>
          Kitchens
        </NavLink>
        <NavLink to="/admin/activity">Activity</NavLink>
      </nav>
      {tab === 'activity' ? <Activity /> : <Kitchens />}
    </>
  );
}

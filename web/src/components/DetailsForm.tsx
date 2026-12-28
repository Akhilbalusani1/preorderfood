import type { ManagedRestaurant } from '@pof/shared';
import { useState, type FormEvent } from 'react';
import { fieldsOf } from '../api/client.ts';
import { useAdminUpdate, useSaveRestaurant } from '../api/hooks.ts';
import { PhotoInput } from './PhotoInput.tsx';
import { Field, Problem } from './ui.tsx';

/** Name, address, photo and the like. Owners cannot change what an admin has checked; admins can change everything. */
export function DetailsForm({ restaurant: r, admin, onSaved }: { restaurant: ManagedRestaurant; admin?: boolean; onSaved?: () => void }) {
  const owner = useSaveRestaurant(r.id);
  const asAdmin = useAdminUpdate(r.id);
  const { error, isPending, isSuccess } = admin ? asAdmin : owner;
  const [photo, setPhoto] = useState(r.photo);
  const fields = fieldsOf(error);
  const locked = !admin && (r.status === 'approved' || r.status === 'suspended');
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Locked fields are disabled, and a form leaves disabled fields out.
    const { tax, ...rest } = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    const body = { ...rest, photo };
    if (admin) asAdmin.mutate({ ...body, taxRateBps: Math.round(Number(tax) * 100) }, { onSuccess: onSaved });
    else owner.mutate(body, { onSuccess: onSaved });
  };
  return (
    <form className="details" onSubmit={submit}>
      {error && <Problem error={error} />}
      <PhotoInput rid={r.id} name={r.name} value={photo} onChange={setPhoto} />
      {locked && <p className="muted">We checked your name, area, address and licence when you joined. Ask us if they need to change.</p>}
      <div className="pair">
        <Field
          label="Restaurant name"
          name="name"
          defaultValue={r.name}
          disabled={locked}
          required
          minLength={2}
          maxLength={80}
          error={fields.name}
        />
        <Field label="Cuisine" name="cuisine" defaultValue={r.cuisine} required minLength={2} maxLength={40} error={fields.cuisine} />
      </div>
      <div className="pair">
        <Field label="Area" name="area" defaultValue={r.area} disabled={locked} required minLength={2} maxLength={60} error={fields.area} />
        <Field label="Phone for guests" name="phone" type="tel" defaultValue={r.phone} required error={fields.phone} />
      </div>
      <Field
        label="Address"
        name="address"
        defaultValue={r.address}
        disabled={locked}
        required
        minLength={5}
        maxLength={160}
        error={fields.address}
      />
      <Field label="Description" name="description" defaultValue={r.description} maxLength={240} error={fields.description} />
      <div className="pair">
        <Field
          label="FSSAI licence number (optional)"
          name="licence"
          inputMode="numeric"
          defaultValue={r.licence}
          disabled={locked}
          maxLength={14}
          error={fields.licence}
        />
        {admin && (
          <Field
            label="Tax, percent"
            name="tax"
            type="number"
            min={0}
            max={28}
            step="0.01"
            defaultValue={r.taxRateBps / 100}
            required
            error={fields.taxRateBps}
          />
        )}
      </div>
      <div className="actions">
        <button className="button" disabled={isPending}>
          {isPending ? 'Saving…' : 'Save details'}
        </button>
        <span role="status">{isSuccess && 'Saved.'}</span>
      </div>
    </form>
  );
}

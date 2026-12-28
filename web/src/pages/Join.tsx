import { useState } from 'react';
import { Link, Navigate } from 'react-router';
import { fieldsOf } from '../api/client.ts';
import { useJoin, useLogout, useMe } from '../api/hooks.ts';
import { Empty, Field, PageTitle, Photo, Problem } from '../components/ui.tsx';

export default function Join() {
  const { data: me } = useMe();
  const join = useJoin();
  const logout = useLogout();
  const [sent, setSent] = useState(false);
  const errors = fieldsOf(join.error);
  // Bad details are reported as "owner.email"; an email already in use as plain "email".
  const owner = (name: string) => errors[`owner.${name}`] ?? errors[name];
  const place = (name: string) => errors[`restaurant.${name}`];

  if (me && (sent || me.role === 'restaurant')) return <Navigate to="/manage" replace />;
  if (me)
    return (
      <>
        <PageTitle title="Add your restaurant" />
        <Empty title="A restaurant needs its own account.">
          <p>You are signed in as {me.email}. Sign out, then register the restaurant with a different email.</p>
          <button type="button" className="button" disabled={logout.isPending} onClick={() => logout.mutate()}>
            Sign out and continue
          </button>
        </Empty>
      </>
    );
  return (
    <div className="join">
      <div className="join-side">
        <Photo src="/photos/konkan-lunch-home.webp" name="" eager />
        <div>
          <PageTitle title="Add your restaurant" />
          <ol className="next">
            <li>
              <strong>Tell us about it</strong> A few details, about three minutes.
            </li>
            <li>
              <strong>We check them</strong> You get an email either way. Add your menu while you wait.
            </li>
            <li>
              <strong>Guests book you</strong> You see each table, its dishes and when to start cooking.
            </li>
          </ol>
        </div>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const v = (name: string) => String(form.get(name) ?? '');
          setSent(true);
          join.mutate(
            {
              owner: { name: v('ownerName'), email: v('email'), phone: v('ownerPhone'), password: v('password') },
              restaurant: {
                name: v('name'),
                cuisine: v('cuisine'),
                area: v('area'),
                address: v('address'),
                phone: v('phone'),
                description: v('description'),
                licence: v('licence'),
                photo: '',
                seats: Number(v('seats')),
              },
            },
            { onError: () => setSent(false) },
          );
        }}
      >
        <fieldset>
          <legend>The restaurant</legend>
          <Field label="Restaurant name" name="name" required minLength={2} maxLength={80} error={place('name')} />
          <div className="pair">
            <Field label="Cuisine" name="cuisine" required minLength={2} maxLength={40} placeholder="Kerala" error={place('cuisine')} />
            <Field label="Seats" name="seats" type="number" inputMode="numeric" required min={1} max={500} error={place('seats')} />
          </div>
          <Field label="Address" name="address" autoComplete="street-address" required minLength={5} maxLength={160} error={place('address')} />
          <div className="pair">
            <Field label="Area" name="area" required minLength={2} maxLength={60} placeholder="HSR Layout" error={place('area')} />
            <Field label="Phone for guests" name="phone" type="tel" required error={place('phone')} />
          </div>
          <Field
            label="FSSAI licence number (optional)"
            name="licence"
            inputMode="numeric"
            maxLength={14}
            hint="14 digits. It helps us check you faster."
            error={place('licence')}
          />
          <Field label="What makes it special? (optional)" name="description" maxLength={240} error={place('description')} />
        </fieldset>
        <fieldset>
          <legend>You, the owner</legend>
          <Field label="Your name" name="ownerName" autoComplete="name" required minLength={2} maxLength={80} error={owner('name')} />
          <div className="pair">
            <Field label="Email" name="email" type="email" autoComplete="email" required maxLength={254} error={owner('email')} />
            <Field label="Your mobile number" name="ownerPhone" type="tel" autoComplete="tel" required error={owner('phone')} />
          </div>
          <Field
            label="Password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
            maxLength={128}
            hint="At least 10 characters."
            error={owner('password')}
          />
        </fieldset>
        {join.error && <Problem error={join.error} />}
        <button className="button button-wide" disabled={join.isPending}>
          {join.isPending ? 'Sending…' : 'Send for approval'}
        </button>
        <p>
          Already registered? <Link to="/sign-in">Sign in</Link>
        </p>
      </form>
    </div>
  );
}

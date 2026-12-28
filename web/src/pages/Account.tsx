import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { fieldsOf } from '../api/client.ts';
import { useChangePassword, useLogin, useLogout, useMe, useRegister, useUpdateProfile } from '../api/hooks.ts';
import { Field, PageTitle, Photo, Problem } from '../components/ui.tsx';
import { EMPTY, setCart } from '../lib/cart.ts';
import { safeNext } from '../lib/format.ts';

export const valuesOf = (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
};
const homeFor = (role?: string) => (role === 'admin' ? '/admin' : role === 'restaurant' ? '/manage' : '/');

export function SignIn({ mode }: { mode: 'sign-in' | 'register' }) {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const { data: me } = useMe();
  const login = useLogin();
  const register = useRegister();
  const joining = mode === 'register';
  const { error, isPending } = joining ? register : login;
  const fields = fieldsOf(error);
  const query = next ? `?next=${encodeURIComponent(next)}` : '';
  if (me) return <Navigate to={next ?? homeFor(me.role)} replace />;

  return (
    <div className="door">
      <Photo src="/photos/hero.webp" name="" eager />
      <div className="door-in">
        <PageTitle title={joining ? 'Create an account' : 'Sign in'} />
        {next === '/book' && <p>Your table and dishes are saved. {joining ? 'Create an account' : 'Sign in'} to book them.</p>}
        <form
          key={mode}
          onSubmit={(event) => {
            const { name = '', email = '', phone = '', password = '' } = valuesOf(event);
            if (joining) register.mutate({ name, email, phone, password });
            else login.mutate({ email, password });
          }}
        >
          {error && <Problem error={error} />}
          {joining && <Field label="Name" name="name" autoComplete="name" required minLength={2} maxLength={80} error={fields.name} />}
          <Field label="Email" name="email" type="email" autoComplete="email" required maxLength={254} error={fields.email} />
          {joining && (
            <Field
              label="Mobile number"
              name="phone"
              type="tel"
              autoComplete="tel"
              required
              hint="The restaurant sees this, so they can call you about your booking."
              error={fields.phone}
            />
          )}
          <Field
            label="Password"
            name="password"
            type="password"
            autoComplete={joining ? 'new-password' : 'current-password'}
            required
            minLength={joining ? 10 : 1}
            maxLength={128}
            hint={joining ? 'At least 10 characters. This demo cannot send reset emails, so keep it safe.' : undefined}
            error={fields.password}
          />
          <button className="button button-wide" disabled={isPending}>
            {isPending ? 'One moment…' : joining ? 'Create account' : 'Sign in'}
          </button>
        </form>
        <p>
          {joining ? (
            <>
              Already registered? <Link to={`/sign-in${query}`}>Sign in</Link>
            </>
          ) : (
            <>
              New here? <Link to={`/register${query}`}>Create an account</Link>
            </>
          )}
        </p>
        <p className="door-owner">
          Run a restaurant? <Link to="/join">Add it here</Link>
        </p>
      </div>
    </div>
  );
}

export function Account() {
  const navigate = useNavigate();
  const { data: me } = useMe();
  const profile = useUpdateProfile();
  const password = useChangePassword();
  const logout = useLogout();
  const [passwordForm, setPasswordForm] = useState(0);
  if (!me) return null;
  const profileFields = fieldsOf(profile.error);
  const passwordFields = fieldsOf(password.error);
  return (
    <div className="narrow">
      <PageTitle title="Account" />
      <p className="muted">Signed in as {me.email}</p>
      <form
        onSubmit={(event) => {
          const { name = '', phone = '' } = valuesOf(event);
          profile.mutate({ name, phone });
        }}
      >
        <h2>Your details</h2>
        {profile.error && <Problem error={profile.error} />}
        <Field label="Name" name="name" autoComplete="name" defaultValue={me.name} required minLength={2} maxLength={80} error={profileFields.name} />
        <Field label="Mobile number" name="phone" type="tel" autoComplete="tel" defaultValue={me.phone} required error={profileFields.phone} />
        <div className="actions">
          <button className="button" disabled={profile.isPending}>
            Save details
          </button>
          <span role="status">{profile.isSuccess && 'Saved.'}</span>
        </div>
      </form>
      <form
        key={passwordForm}
        onSubmit={(event) => {
          const { currentPassword = '', newPassword = '' } = valuesOf(event);
          password.mutate({ currentPassword, newPassword }, { onSuccess: () => setPasswordForm((n) => n + 1) });
        }}
      >
        <h2>Change password</h2>
        {password.error && <Problem error={password.error} />}
        <Field
          label="Current password"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
          error={passwordFields.currentPassword}
        />
        <Field
          label="New password"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={10}
          maxLength={128}
          hint="At least 10 characters. Other devices will be signed out."
          error={passwordFields.newPassword}
        />
        <div className="actions">
          <button className="button" disabled={password.isPending}>
            Change password
          </button>
          <span role="status">{password.isSuccess && 'Password changed.'}</span>
        </div>
      </form>
      <h2>Sign out</h2>
      {logout.error && <Problem error={logout.error} />}
      <button
        type="button"
        className="button button-quiet"
        disabled={logout.isPending}
        onClick={() =>
          logout.mutate(undefined, {
            onSuccess: () => {
              setCart(EMPTY);
              void navigate('/');
            },
          })
        }
      >
        Sign out on this device
      </button>
    </div>
  );
}

import type { Diet, PageMeta } from '@pof/shared';
import { MAX_QUANTITY } from '@pof/shared';
import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { messageOf } from '../api/client.ts';

export function useTitle(title: string) {
  useEffect(() => {
    document.title = `${title} | PreOrderFood`;
  }, [title]);
}

/** Page heading. Takes focus when the page opens so keyboard and screen-reader users start in the right place. */
export function PageTitle({ children, title }: { children?: ReactNode; title: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useTitle(title);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <h1 ref={ref} tabIndex={-1}>
      {children ?? title}
    </h1>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  ...input
}: {
  label: string;
  hint?: string;
  error?: string;
  children?: (props: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }) => ReactNode;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'children'>) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  const wiring = { id, 'aria-describedby': describedBy, 'aria-invalid': error ? (true as const) : undefined };
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children ? children(wiring) : <input {...input} {...wiring} />}
      {hint && (
        <p className="field-hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {error && (
        <p className="field-error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

export const Problem = ({ error, retry }: { error: unknown; retry?: () => void }) => (
  <div className="notice notice-bad" role="alert">
    <p>{messageOf(error)}</p>
    {retry && (
      <button type="button" className="link" onClick={retry}>
        Try again
      </button>
    )}
  </div>
);
export const Loading = ({ what }: { what: string }) => (
  <p className="loading" role="status">
    Loading {what}…
  </p>
);
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="empty">
    <h2>{title}</h2>
    {children}
  </div>
);

const DIET: Record<Diet, string> = { veg: 'Vegetarian', egg: 'Contains egg', nonveg: 'Non-vegetarian' };
/** The square-and-dot mark used on Indian food packaging. */
export const DietMark = ({ diet }: { diet: Diet }) => (
  <svg className={`diet diet-${diet}`} viewBox="0 0 16 16" role="img" aria-label={DIET[diet]}>
    <rect x="1" y="1" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" />
    {diet === 'nonveg' ? <path d="M8 4.2 12 11.4H4z" fill="currentColor" /> : <circle cx="8" cy="8" r="3.4" fill="currentColor" />}
  </svg>
);

export function Stepper({
  name,
  quantity,
  max,
  onChange,
}: {
  name: string;
  quantity: number;
  max: number | null;
  onChange: (quantity: number) => void;
}) {
  const limit = Math.min(max ?? MAX_QUANTITY, MAX_QUANTITY);
  return (
    <div className="stepper" role="group" aria-label={`Quantity of ${name}`}>
      <button type="button" onClick={() => onChange(quantity - 1)} aria-label={quantity === 1 ? `Remove ${name}` : `One less ${name}`}>
        −
      </button>
      <output key={quantity} aria-live="polite">
        {quantity}
      </output>
      <button type="button" onClick={() => onChange(quantity + 1)} disabled={quantity >= limit} aria-label={`One more ${name}`}>
        +
      </button>
    </div>
  );
}

export function Pager({ meta, onPage }: { meta: PageMeta; onPage: (page: number) => void }) {
  const pages = Math.ceil(meta.total / meta.pageSize);
  if (pages <= 1) return null;
  return (
    <nav className="pager" aria-label="Pages">
      <button type="button" className="button button-quiet" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>
        Previous
      </button>
      <span>
        Page {meta.page} of {pages}
      </span>
      <button type="button" className="button button-quiet" disabled={meta.page >= pages} onClick={() => onPage(meta.page + 1)}>
        Next
      </button>
    </nav>
  );
}

/** Native modal dialog: focus trapping, Escape and focus return come from the browser. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dialog-body">
        <h2 id={id}>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

export function Confirm({
  title,
  children,
  action,
  danger,
  needsReason,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  action: string;
  danger?: boolean;
  needsReason?: boolean;
  busy?: boolean;
  error?: unknown;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(reason.trim());
        }}
      >
        <div className="dialog-text">{children}</div>
        {needsReason && (
          <Field
            label="Reason, shown to the customer"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            required
            minLength={3}
            maxLength={160}
          />
        )}
        {error ? <Problem error={error} /> : null}
        <div className="actions">
          <button className={`button ${danger ? 'button-danger' : ''}`} disabled={busy}>
            {busy ? 'Working…' : action}
          </button>
          <button type="button" className="button button-quiet" onClick={onClose}>
            Go back
          </button>
        </div>
      </form>
    </Dialog>
  );
}

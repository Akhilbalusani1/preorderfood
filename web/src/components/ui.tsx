import type { Diet, PageMeta } from '@pof/shared';
import { MAX_QUANTITY } from '@pof/shared';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { messageOf } from '../api/client.ts';

/** One spring for everything that moves under a finger. */
export const SPRING = { type: 'spring', stiffness: 480, damping: 36 } as const;

export function useTitle(title: string) {
  useEffect(() => {
    document.title = `${title} | PreOrderFood`;
  }, [title]);
}

/** The current time, refreshed often enough for a countdown in minutes. */
export function useNow(every = 10_000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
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

const ICONS = {
  plate: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Z',
  calendar: 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm-1 5h16M8 3v4m8-4v4',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7.5 8.5c.6-4 3.700-6 7.500-6s6.900 2 7.500 6',
  shop: 'M4 9.500 5.500 4h13L20 9.500M4 9.500a2.700 2.700 0 0 0 5.330 0 2.700 2.700 0 0 0 5.340 0 2.700 2.700 0 0 0 5.330 0M5.500 12.500V20h13v-7.500M10 20v-4.500h4V20',
  shield: 'M12 3 5 5.800v5.400c0 4.300 2.900 7.700 7 9.800 4.100-2.100 7-5.500 7-9.800V5.800L12 3Zm-3 9 2.200 2.200L15.200 10',
  chat: 'M4 5h16v11H9.500L5 20v-4H4V5Z',
  phone: 'M6 3.500h3l1.500 4-2 1.500a12 12 0 0 0 6 6l1.500-2 4 1.500v3a2 2 0 0 1-2.200 2A17 17 0 0 1 4 5.700a2 2 0 0 1 2-2.200Z',
  clock: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17ZM12 7.500V12l3 2',
  check: 'm5 12.500 4.500 4.500L19 7.500',
  send: 'M4 12 20 4.500 15.500 20 11.500 13 4 12Zm7.500 1L20 4.500',
} as const;
export const Icon = ({ name }: { name: keyof typeof ICONS }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={ICONS[name]} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** A photo that fades in once loaded, or the dish's initial on a coloured plate when there is none. */
export function Photo({ src, name, className = '', eager }: { src: string; name: string; className?: string; eager?: boolean }) {
  const [state, setState] = useState<'loading' | 'shown' | 'broken'>('loading');
  if (!src || state === 'broken')
    return (
      <span className={`photo photo-none ${className}`} aria-hidden="true">
        {name.charAt(0)}
      </span>
    );
  return (
    <span className={`photo ${className}`}>
      <img
        src={src}
        alt=""
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        className={state === 'shown' ? 'shown' : ''}
        // A cached image can finish before React attaches its listener.
        ref={(img) => {
          if (img?.complete && img.naturalWidth) setState('shown');
        }}
        onLoad={() => setState('shown')}
        onError={() => setState('broken')}
      />
    </span>
  );
}

/** Navigation or filter marks slide between options instead of blinking. */
export const Marker = ({ id }: { id: string }) => <motion.span layoutId={id} className="marker" transition={SPRING} aria-hidden="true" />;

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
  <div className="loading" role="status">
    <span className="loading-dots" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
    <span className="sr">Loading {what}</span>
  </div>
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
    <rect x="1" y="1" width="14" height="14" fill="#fff" stroke="currentColor" strokeWidth="1.6" />
    {diet === 'nonveg' ? <path d="M8 4.2 12 11.4H4z" fill="currentColor" /> : <circle cx="8" cy="8" r="3.4" fill="currentColor" />}
  </svg>
);

/** A number that rolls up or down when it changes. */
export function Roll({ value, children }: { value: number; children?: ReactNode }) {
  const [shown, setShown] = useState({ value, up: true });
  if (shown.value !== value) setShown({ value, up: value > shown.value });
  const from = shown.up ? '70%' : '-70%';
  return (
    <span className="roll">
      <motion.span key={value} initial={{ y: from, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={SPRING}>
        {children ?? value}
      </motion.span>
    </span>
  );
}

export function Stepper({
  name,
  quantity,
  max,
  min = 0,
  onChange,
}: {
  /** Read as "Quantity of dosa" or, with a minimum, as the plain name. */
  name: string;
  quantity: number;
  max: number | null;
  min?: number;
  onChange: (quantity: number) => void;
}) {
  const limit = Math.min(max ?? MAX_QUANTITY, MAX_QUANTITY);
  return (
    <div className="stepper" role="group" aria-label={min ? name : `Quantity of ${name}`}>
      <button
        type="button"
        onClick={() => onChange(quantity - 1)}
        disabled={quantity <= min}
        aria-label={quantity === 1 && !min ? `Remove ${name}` : `One less ${name}`}
      >
        −
      </button>
      <output aria-live="polite">
        <Roll value={quantity} />
      </output>
      <button type="button" onClick={() => onChange(quantity + 1)} disabled={quantity >= limit} aria-label={`One more ${name}`}>
        +
      </button>
    </div>
  );
}

export function Switch({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="switch">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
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
export function Dialog({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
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
      className={wide ? 'wide' : ''}
      aria-labelledby={id}
      onCancel={(e) => {
        // A file picker inside the dialog also reports "cancel"; only the dialog's own one closes it.
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dialog-body">
        <header>
          <h2 id={id}>{title}</h2>
          <button type="button" className="close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>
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
  reason: reasonLabel,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  action: string;
  danger?: boolean;
  /** When set, a reason is required under this label. */
  reason?: string;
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
        {reasonLabel && (
          <Field label={reasonLabel} value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} maxLength={160} />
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

/** Opens and closes with its content's height. */
export const Reveal = ({ when, children }: { when: boolean; children: ReactNode }) => (
  <AnimatePresence initial={false}>
    {when && (
      <motion.div
        className="reveal"
        initial={{ height: 0, opacity: 0 }}
        animate={{ height: 'auto', opacity: 1 }}
        exit={{ height: 0, opacity: 0 }}
        transition={{ duration: 0.24, ease: [0.2, 0.7, 0.2, 1] }}
      >
        {children}
      </motion.div>
    )}
  </AnimatePresence>
);

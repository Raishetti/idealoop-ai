import { clsx } from 'clsx';
import { AlertTriangle, Inbox, Loader2, X } from 'lucide-react';
import { ButtonHTMLAttributes, forwardRef, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { initials } from '@/lib/format';

// ───────────── Button ─────────────
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const variants: Record<Variant, string> = {
  primary: 'bg-pine text-white hover:bg-pine-dark disabled:bg-pine/50',
  secondary: 'bg-surface text-ink border border-line-strong hover:bg-canvas disabled:text-ink-muted',
  ghost: 'text-pine hover:bg-pine-tint disabled:text-ink-muted',
  danger: 'bg-danger text-white hover:bg-danger/90 disabled:bg-danger/50',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ variant = 'secondary', size = 'md', loading, icon, children, className, disabled, ...rest }, ref) {
  return (
    <button
      ref={ref}
      className={clsx('inline-flex items-center justify-center gap-2 rounded-control font-medium transition-colors duration-[120ms] disabled:cursor-not-allowed', variants[variant],
        size === 'sm' ? 'h-8 px-3 text-small' : size === 'lg' ? 'h-11 px-5 text-ui' : 'h-9 px-4 text-ui', className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Loader2 size={16} className="animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
});

// ───────────── Badge ─────────────
export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'ai' | 'pine';
const tones: Record<Tone, string> = {
  neutral: 'bg-[#EEF1F4] text-ink-muted', info: 'bg-info-tint text-info', success: 'bg-success-tint text-success', warning: 'bg-warning-tint text-warning',
  danger: 'bg-danger-tint text-danger', ai: 'bg-marigold-tint text-marigold-ink', pine: 'bg-pine-tint text-pine',
};
export function Badge({ tone = 'neutral', children, className, title }: { tone?: Tone; children: ReactNode; className?: string; title?: string }) {
  return <span title={title} className={clsx('inline-flex items-center gap-1 whitespace-nowrap rounded-control px-2 py-0.5 text-micro font-medium', tones[tone], className)}>{children}</span>;
}

export function DemoBadge() {
  return <Badge tone="neutral" title="Fictional sample data seeded for the demo">Demo data</Badge>;
}

// ───────────── Panel ─────────────
export function Panel({ title, actions, children, variant = 'default', className, footer, id }: {
  title?: ReactNode; actions?: ReactNode; children: ReactNode; variant?: 'default' | 'ai' | 'provisional'; className?: string; footer?: ReactNode; id?: string;
}) {
  return (
    <section id={id} className={clsx('rounded-panel border border-line bg-surface', variant === 'ai' && 'ai-rule bg-marigold-tint/40', variant === 'provisional' && 'provisional border-warning', className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          {typeof title === 'string' ? <h3 className="text-h3 font-semibold">{title}</h3> : title}
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="p-4">{children}</div>
      {footer && <footer className="border-t border-line px-4 py-3">{footer}</footer>}
    </section>
  );
}

// ───────────── Form fields ─────────────
interface FieldShell { label: string; helper?: ReactNode; error?: string; required?: boolean; counter?: { value: number; max: number } }

function Shell({ id, label, helper, error, required, counter, children }: FieldShell & { id: string; children: ReactNode }) {
  const showCounter = counter && counter.value >= counter.max * 0.8;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-ui font-medium">{label}{required && <span className="text-danger" aria-hidden> *</span>}</label>
      {children}
      <div className="flex justify-between gap-2 text-small">
        {error ? <span id={`${id}-msg`} className="flex items-center gap-1 text-danger" role="alert"><AlertTriangle size={14} aria-hidden />{error}</span>
          : helper ? <span id={`${id}-msg`} className="text-ink-muted">{helper}</span> : <span />}
        {showCounter && <span className={clsx('tnum', counter.value > counter.max ? 'text-danger' : 'text-ink-muted')}>{counter.value} / {counter.max}</span>}
      </div>
    </div>
  );
}

const inputCls = (error?: string) => clsx('w-full rounded-control border bg-surface px-3 text-ui placeholder:text-ink-muted/70', error ? 'border-danger' : 'border-line-strong');

export const TextField = forwardRef<HTMLInputElement, FieldShell & InputHTMLAttributes<HTMLInputElement>>(function TextField({ label, helper, error, required, counter, className, ...rest }, ref) {
  const id = useId();
  return <Shell {...{ id, label, helper, error, required, counter }}><input ref={ref} id={id} aria-invalid={!!error} aria-describedby={`${id}-msg`} className={clsx(inputCls(error), 'h-9', className)} {...rest} /></Shell>;
});

export const TextArea = forwardRef<HTMLTextAreaElement, FieldShell & TextareaHTMLAttributes<HTMLTextAreaElement>>(function TextArea({ label, helper, error, required, counter, className, rows = 4, ...rest }, ref) {
  const id = useId();
  return <Shell {...{ id, label, helper, error, required, counter }}><textarea ref={ref} id={id} rows={rows} aria-invalid={!!error} aria-describedby={`${id}-msg`} className={clsx(inputCls(error), 'py-2 text-body', className)} {...rest} /></Shell>;
});

export const Select = forwardRef<HTMLSelectElement, FieldShell & SelectHTMLAttributes<HTMLSelectElement> & { options: { value: string; label: string }[]; placeholder?: string }>(
  function Select({ label, helper, error, required, options, placeholder, className, ...rest }, ref) {
    const id = useId();
    return (
      <Shell {...{ id, label, helper, error, required }}>
        <select ref={ref} id={id} aria-invalid={!!error} aria-describedby={`${id}-msg`} className={clsx(inputCls(error), 'h-9', className)} {...rest}>
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </Shell>
    );
  },
);

export function Checkbox({ label, description, ...rest }: { label: ReactNode; description?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className="flex items-start gap-2">
      <input id={id} type="checkbox" className="mt-0.5 h-4 w-4 rounded border-line-strong accent-pine" {...rest} />
      <label htmlFor={id} className="text-ui">{label}{description && <span className="block text-small text-ink-muted">{description}</span>}</label>
    </div>
  );
}

// ───────────── Feedback states ─────────────
export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('animate-pulse rounded-control bg-line/70', className)} aria-hidden />;
}

export function LoadingBlock({ rows = 3 }: { rows?: number }) {
  return <div className="flex flex-col gap-3" role="status" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-5 w-full" />)}</div>;
}

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
      <div className="text-ink-muted" aria-hidden>{icon ?? <Inbox size={28} />}</div>
      <p className="text-h3 font-semibold">{title}</p>
      {body && <p className="max-w-read text-ui text-ink-muted">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const e = error as { message?: string; requestId?: string; status?: number };
  return (
    <div className="flex flex-col items-start gap-2 rounded-panel border border-danger/40 bg-danger-tint p-4" role="alert">
      <p className="font-semibold text-danger">{e?.status === 404 ? 'Not found' : 'This could not be loaded'}</p>
      <p className="text-ui">{e?.message ?? 'Something went wrong.'}</p>
      {e?.requestId && <p className="text-small text-ink-muted">Request id: <span className="tnum">{e.requestId}</span></p>}
      {retry && <Button size="sm" onClick={retry}>Try again</Button>}
    </div>
  );
}

export function Avatar({ name, size = 32 }: { name?: string | null; size?: 24 | 32 | 40 }) {
  return (
    <span title={name ?? undefined} className="inline-flex shrink-0 items-center justify-center rounded-full bg-pine-tint font-semibold text-pine" style={{ width: size, height: size, fontSize: size / 2.6 }}>
      {initials(name)}
    </span>
  );
}

// ───────────── Tabs ─────────────
export function Tabs<T extends string>({ items, value, onChange, label }: { items: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void; label: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const next = e.key === 'ArrowRight' ? (i + 1) % items.length : e.key === 'ArrowLeft' ? (i - 1 + items.length) % items.length : -1;
    if (next >= 0) {
      e.preventDefault();
      refs.current[next]?.focus();
      onChange(items[next]!.id);
    }
  };
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-line">
      {items.map((t, i) => (
        <button key={t.id} ref={(el) => (refs.current[i] = el)} role="tab" aria-selected={value === t.id} tabIndex={value === t.id ? 0 : -1} onKeyDown={(e) => onKey(e, i)} onClick={() => onChange(t.id)}
          className={clsx('-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-ui font-medium', value === t.id ? 'border-pine text-pine' : 'border-transparent text-ink-muted hover:text-ink')}>
          {t.label}{t.count !== undefined && <span className="ml-1.5 rounded-full bg-canvas px-1.5 text-micro tnum">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

// ───────────── Modal and drawer ─────────────
export function Modal({ open, onClose, title, children, footer, size = 'md', busy }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg'; busy?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>('input, textarea, select, button:not([data-close])');
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
      if (e.key === 'Tab' && ref.current) {
        const f = [...ref.current.querySelectorAll<HTMLElement>('a, button, input, textarea, select, [tabindex]:not([tabindex="-1"])')].filter((el) => !el.hasAttribute('disabled'));
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1]!.focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0]!.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); previous?.focus(); };
  }, [open, onClose, busy]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={clsx('flex max-h-[90vh] w-full flex-col rounded-modal bg-surface shadow-modal', size === 'sm' ? 'max-w-[440px]' : size === 'lg' ? 'max-w-[880px]' : 'max-w-[640px]')}>
        <header className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-h2 font-semibold">{title}</h2>
          <button data-close aria-label="Close" onClick={onClose} disabled={busy} className="rounded-control p-1 text-ink-muted hover:bg-canvas"><X size={18} /></button>
        </header>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export function Drawer({ open, onClose, title, children, width = 480 }: { open: boolean; onClose: () => void; title: string; children: ReactNode; width?: 480 | 720 }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/45" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside role="dialog" aria-modal="true" aria-label={title} className="flex h-full w-full flex-col bg-surface shadow-modal" style={{ maxWidth: width }}>
        <header className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-h2 font-semibold">{title}</h2>
          <button aria-label="Close" onClick={onClose} className="rounded-control p-1 text-ink-muted hover:bg-canvas"><X size={18} /></button>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </aside>
    </div>,
    document.body,
  );
}

// ───────────── Page header ─────────────
export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-h1 font-semibold">{title}</h1>
        {subtitle && <p className="mt-1 text-ui text-ink-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, hint, demo }: { label: string; value: ReactNode; hint?: ReactNode; demo?: boolean }) {
  return (
    <div className="rounded-panel border border-line bg-surface p-4">
      <div className="flex items-center justify-between gap-2"><p className="text-small text-ink-muted">{label}</p>{demo && <DemoBadge />}</div>
      <p className="mt-1 text-display font-semibold tracking-[-0.01em] tnum">{value}</p>
      {hint && <p className="mt-1 text-small text-ink-muted">{hint}</p>}
    </div>
  );
}

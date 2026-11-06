import { AlertCircle, AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Info, RefreshCw, SearchX, ShieldCheck, X, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

/* ---------- Dialogs ---------- */

type ModalProps = {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  variant?: 'default' | 'wide' | 'drawer';
  description?: string;
};

/** Accessible native <dialog> with focus return, Escape and backdrop dismissal. */
export function Modal({ title, onClose, children, footer, variant = 'default', description }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement as HTMLElement | null;
    dialog?.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      dialog?.close();
      document.body.style.overflow = '';
      previous?.focus?.();
    };
  }, []);
  const className = variant === 'wide' ? 'dialog dialog-wide' : variant === 'drawer' ? 'dialog dialog-drawer' : 'dialog';
  return (
    <dialog
      ref={ref}
      className={className}
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); closeRef.current(); }}
      onClick={(event) => { if (event.target === ref.current) closeRef.current(); }}
    >
      <div className={`flex flex-col ${variant === 'drawer' ? 'h-full' : 'max-h-[calc(100dvh-24px)]'}`}>
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 id={titleId} className="text-lg font-bold">{title}</h2>
            {description && <p className="mt-1 text-sm text-muted">{description}</p>}
          </div>
          <button type="button" className="icon-btn -mr-2 -mt-1" aria-label="Close" onClick={onClose}><X /></button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-3 border-t border-line bg-canvas px-5 py-4 sm:px-6">{footer}</div>}
      </div>
    </dialog>
  );
}

type ConfirmProps = {
  title: string;
  description: string;
  confirmLabel?: string;
  tone?: 'danger' | 'primary';
  onConfirm: () => Promise<unknown> | unknown;
  onClose: () => void;
};

export function ConfirmDialog({ title, description, confirmLabel = 'Confirm', tone = 'danger', onConfirm, onClose }: ConfirmProps) {
  const [working, setWorking] = useState(false);
  const [error,setError]=useState('');
  const confirm = async () => {
    setWorking(true);
    setError('');
    try {
      await onConfirm();
      onClose();
    } catch(error) {
      setError(error instanceof Error?error.message:'This action could not be completed. Please try again.');
    } finally {
      setWorking(false);
    }
  };
  return (
    <Modal
      title={title}
      onClose={() => { if (!working) onClose(); }}
      footer={(
        <>
          <button type="button" className="btn btn-outline" disabled={working} onClick={onClose}>Cancel</button>
          <button type="button" className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`} disabled={working} onClick={confirm}>
            {working && <span className="spinner" />}{confirmLabel}
          </button>
        </>
      )}
    >
      <div className="flex gap-3">
        <AlertTriangle className={`mt-0.5 size-5 shrink-0 ${tone === 'danger' ? 'text-danger' : 'text-sky'}`} />
        <p className="text-[15px] leading-relaxed text-muted">{description}</p>
      </div>
        {error&&<p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
    </Modal>
  );
}

/* ---------- Feedback ---------- */

const noticeIcons: Record<string, LucideIcon> = { error: AlertCircle, success: CheckCircle2, info: Info, warning: AlertTriangle };

export function Notice({ tone = 'info', children, onDismiss, className = '' }: { tone?: 'error' | 'success' | 'info' | 'warning'; children: ReactNode; onDismiss?: () => void; className?: string }) {
  const Icon = noticeIcons[tone]!;
  return (
    <div className={`notice notice-${tone} ${className}`} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon aria-hidden="true" />
      <div className="flex-1">{children}</div>
      {onDismiss && (
        <button type="button" className="-m-1 rounded-lg p-1 opacity-70 hover:opacity-100" aria-label="Dismiss" onClick={onDismiss}>
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

export function EmptyState({ icon: Icon = SearchX, title, children, action }: { icon?: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand-strong"><Icon className="size-7" aria-hidden="true" /></span>
      <h3 className="mt-4 text-lg font-bold">{title}</h3>
      {children && <div className="mt-1.5 max-w-md text-[15px] text-muted">{children}</div>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-3">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry, title = 'We could not load this' }: { message: string; onRetry?: () => void; title?: string }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center" role="alert">
      <span className="grid size-14 place-items-center rounded-2xl bg-danger-soft text-danger"><AlertCircle className="size-7" aria-hidden="true" /></span>
      <h3 className="mt-4 text-lg font-bold">{title}</h3>
      <p className="mt-1.5 max-w-md text-[15px] text-muted">{message}</p>
      {onRetry && <button type="button" className="btn btn-outline mt-5" onClick={onRetry}><RefreshCw />Try again</button>}
    </div>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return <span className="spinner text-brand" role="status" aria-label={label} />;
}

export function PageLoader({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="grid min-h-[50vh] place-items-center" role="status">
      <div className="flex items-center gap-3 text-muted"><span className="spinner text-brand" />{label}</div>
    </div>
  );
}

export function CardSkeletonGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading properties">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="overflow-hidden rounded-[18px] border border-line bg-white">
          <div className="skeleton aspect-[4/3] rounded-none" />
          <div className="space-y-3 p-5">
            <div className="skeleton h-6 w-1/3" />
            <div className="skeleton h-5 w-4/5" />
            <div className="skeleton h-4 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function TrustNotice({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`flex gap-3 rounded-2xl border border-line bg-white ${compact ? 'p-4' : 'p-5'}`} role="note">
      <ShieldCheck className="mt-0.5 size-5 shrink-0 text-brand-strong" aria-hidden="true" />
      <p className="text-sm leading-relaxed text-muted">
        <strong className="text-ink">Owner-submitted listings.</strong> Vilha reviews listing content but does not inspect properties or verify legal ownership.
        Always visit the property and check title documents before paying any money.
      </p>
    </div>
  );
}

/* ---------- Status badges ---------- */

const statusMap: Record<string, { label: string; tone: string }> = {
  APPROVED: { label: 'Published', tone: 'badge-success' },
  PENDING_REVIEW: { label: 'In review', tone: 'badge-warning' },
  REJECTED: { label: 'Needs changes', tone: 'badge-danger' },
  DRAFT: { label: 'Draft', tone: '' },
  ARCHIVED: { label: 'Archived', tone: '' },
  ACTIVE: { label: 'Active', tone: 'badge-success' },
  INACTIVE: { label: 'Inactive', tone: '' },
  BLOCKED: { label: 'Blocked', tone: 'badge-danger' },
  EXPIRED: { label: 'Expired', tone: '' },
  REFUNDED: { label: 'Refunded', tone: 'badge-info' },
  CAPTURED: { label: 'Paid', tone: 'badge-success' },
  CREATED: { label: 'Awaiting payment', tone: 'badge-warning' },
  AUTHORIZED: { label: 'Authorised', tone: 'badge-info' },
  FAILED: { label: 'Failed', tone: 'badge-danger' },
  OPEN: { label: 'New', tone: 'badge-info' },
  REPLIED: { label: 'Contacted', tone: 'badge-success' },
  CLOSED: { label: 'Closed', tone: '' },
  NEW: { label: 'New', tone: 'badge-info' },
  HANDLED: { label: 'Handled', tone: 'badge-success' },
  RESOLVED: { label: 'Resolved', tone: 'badge-success' },
  DISMISSED: { label: 'Dismissed', tone: '' },
  CUSTOMER: { label: 'Customer', tone: '' },
  OWNER: { label: 'Owner', tone: 'badge-brand' },
  ADMIN: { label: 'Admin', tone: 'badge-dark' },
};

export function StatusBadge({ value }: { value: string }) {
  const item = statusMap[value] ?? { label: value.replaceAll('_', ' ').toLowerCase(), tone: '' };
  return <span className={`badge ${item.tone}`}>{item.label}</span>;
}

/* ---------- Pagination ---------- */

export function Pagination({ page, total, pageSize, onPage }: { page: number; total: number; pageSize: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);
  const numbers = pageWindow(page, pages);
  return (
    <nav className="mt-8 flex flex-col items-center justify-between gap-4 sm:flex-row" aria-label="Pagination">
      <p className="text-sm text-muted">Showing <strong className="text-ink">{start}–{end}</strong> of {total.toLocaleString('en-IN')}</p>
      <div className="flex items-center gap-1.5">
        <button type="button" className="btn btn-outline btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft /><span className="hidden sm:inline">Previous</span></button>
        {numbers.map((value, index) => value === 0
          ? <span key={`gap-${index}`} className="px-1 text-subtle">…</span>
          : (
            <button
              key={value}
              type="button"
              aria-current={value === page ? 'page' : undefined}
              className={`btn btn-sm min-w-9 px-0 ${value === page ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => onPage(value)}
            >{value}</button>
          ))}
        <button type="button" className="btn btn-outline btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><span className="hidden sm:inline">Next</span><ChevronRight /></button>
      </div>
    </nav>
  );
}

function pageWindow(page: number, pages: number) {
  if (pages <= 5) return Array.from({ length: pages }, (_, i) => i + 1);
  const set = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  const sorted = [...set].sort((a, b) => a - b);
  const result: number[] = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1]! > 1) result.push(0);
    result.push(n);
  });
  return result;
}

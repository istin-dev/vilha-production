import { ChevronRight, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import type { Role } from '../types';
import { PageLoader } from './ui';

export type WorkspaceItem = { id: string; label: string; icon: LucideIcon; count?: number };

type Props = {
  eyebrow: string;
  title: string;
  subtitle?: string;
  items: WorkspaceItem[];
  active: string;
  onSelect: (id: string) => void;
  actions?: ReactNode;
  children: ReactNode;
};

/** Shared dashboard shell: a sticky sidebar on desktop and a horizontally scrolling tab bar on mobile. */
export function Workspace({ eyebrow, title, subtitle, items, active, onSelect, actions, children }: Props) {
  return (
    <div className="container-x py-6 lg:py-10">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-10">
        <aside className="min-w-0 lg:sticky lg:top-[calc(var(--header-height)+24px)] lg:self-start">
          <nav aria-label={eyebrow} className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-0">
            {items.map(({ id, label, icon: Icon, count }) => (
              <button
                key={id}
                type="button"
                onClick={() => onSelect(id)}
                aria-current={active === id ? 'page' : undefined}
                className="flex shrink-0 items-center gap-3 rounded-xl border border-line bg-white px-3.5 py-2.5 text-left text-sm font-semibold text-muted transition-colors hover:text-ink aria-[current=page]:border-ink aria-[current=page]:bg-ink aria-[current=page]:text-white lg:border-transparent lg:bg-transparent lg:aria-[current=page]:bg-ink"
              >
                <Icon className="size-[18px] shrink-0" aria-hidden="true" />
                <span className="flex-1 whitespace-nowrap">{label}</span>
                {count !== undefined && count > 0 && <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-bold text-brand-strong">{count}</span>}
              </button>
            ))}
          </nav>
        </aside>
        <section className="min-w-0">
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="eyebrow">{eyebrow}</p>
              <h1 className="mt-2 text-2xl font-extrabold sm:text-3xl">{title}</h1>
              {subtitle && <p className="mt-1.5 text-[15px] text-muted">{subtitle}</p>}
            </div>
            {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
          </div>
          {children}
        </section>
      </div>
    </div>
  );
}

/** Route guard: waits for auth, redirects signed-out visitors to login and enforces roles in the UI. */
export function RequireAuth({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { user, profile, loading,accountError } = useAuth();
  const location = useLocation();
  if (loading) return <PageLoader label="Loading your account…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (!profile) return <PageLoader label="Loading your profile…" />;
  if (roles && !roles.includes(profile.role)) return <Navigate to="/dashboard" replace />;
  if(roles?.includes('ADMIN')&&profile.adminMfaRequired&&!profile.mfaAuthenticated)return <Navigate to="/account-security" replace />;
  return <>{children}</>;
}

/** Summary number. When onClick is given it becomes a button that opens the related section. */
export function Metric({ label, value, hint, icon: Icon, onClick }: { label: string; value: ReactNode; hint?: string; icon: LucideIcon; onClick?: () => void }) {
  const body = (
    <>
      <div className="flex items-center justify-between text-sm font-semibold text-muted">
        <span>{label}</span>
        <span className="grid size-9 place-items-center rounded-xl bg-brand-soft text-brand-strong"><Icon className="size-[18px]" aria-hidden="true" /></span>
      </div>
      <p className="mt-3 text-[28px] font-extrabold tracking-tight text-ink">{value}</p>
      {hint && <p className="mt-0.5 text-sm text-muted">{hint}</p>}
      {onClick && <p className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-brand-strong">View<ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" /></p>}
    </>
  );
  if (!onClick) return <div className="panel !p-5">{body}</div>;
  return (
    <button type="button" onClick={onClick} className="panel group !p-5 text-left transition-all hover:-translate-y-0.5 hover:border-ink/30 hover:shadow-[var(--shadow-lift)]">
      {body}
    </button>
  );
}

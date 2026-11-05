import { GitCompareArrows, Info, X } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { COMPARE_LIMIT, useShortlist } from '../lib/shortlist';
import { useMobileTabBar } from './MobileTabBar';

const hiddenOn = ['/compare', '/admin', '/list-property'];

/** Bottom bar listing the properties picked for comparison, shown once at least one is picked. */
export function CompareBar() {
  const { compare, removeCompare, clearCompare, notice, notify } = useShortlist();
  const { pathname } = useLocation();
  // A message belongs to the page it was shown on.
  useEffect(() => notify(''), [pathname, notify]);
  // Property pages already have a fixed contact bar at the bottom on phones.
  const onPropertyPage = pathname.startsWith('/properties/');
  const tabBar = useMobileTabBar();
  const show = compare.length > 0 && !hiddenOn.some((path) => pathname.startsWith(path));

  return (
    <>
      {notice && (
        <div role="status" className="fixed inset-x-4 top-[calc(var(--header-height)+12px)] z-50 mx-auto flex max-w-md items-start gap-2.5 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white shadow-[var(--shadow-pop)]">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{notice}
        </div>
      )}
      {show && (
        <div className={`fixed inset-x-0 z-40 px-4 ${onPropertyPage ? 'bottom-[84px] lg:bottom-4' : tabBar ? 'bottom-[76px] lg:bottom-4' : 'bottom-4'}`} role="region" aria-label="Compare list">
          <div className="mx-auto flex max-w-3xl items-center gap-3 rounded-2xl border border-line bg-white p-3 shadow-[var(--shadow-pop)] sm:p-3.5">
            <span className="hidden size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-strong sm:grid"><GitCompareArrows className="size-5" aria-hidden="true" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-ink">Compare <span className="font-semibold text-muted">({compare.length}/{COMPARE_LIMIT})</span></p>
              <ul className="scrollbar-none mt-1 flex gap-1.5 overflow-x-auto">
                {compare.map((item) => (
                  <li key={item.id} className="flex max-w-44 shrink-0 items-center gap-1 rounded-full bg-canvas py-0.5 pl-2.5 pr-1 text-xs font-semibold text-ink">
                    <span className="truncate">{item.title.replace(/^\[Sample\]\s*/, '')}</span>
                    <button type="button" className="grid size-5 shrink-0 place-items-center rounded-full hover:bg-line" aria-label={`Remove ${item.title} from compare`} onClick={() => removeCompare(item.id)}><X className="size-3" /></button>
                  </li>
                ))}
              </ul>
            </div>
            <button type="button" className="btn btn-ghost btn-sm hidden sm:inline-flex" onClick={clearCompare}>Clear</button>
            {compare.length >= 2 ? (
              <Link to="/compare" className="btn btn-primary btn-sm shrink-0">Compare now</Link>
            ) : (
              <span className="shrink-0 text-right text-xs font-semibold text-muted">Add 1 more<br className="sm:hidden" /> to compare</span>
            )}
          </div>
        </div>
      )}
    </>
  );
}

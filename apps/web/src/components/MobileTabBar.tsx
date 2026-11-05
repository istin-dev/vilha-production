import { Building2, Heart, Home, Inbox, Search, UserRound, type LucideIcon } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../AuthContext';

/** Pages with their own bottom bar (property contact bar) or full-screen tools. */
const hiddenOn = [/^\/properties\/[^/]+/, /^\/list-property/, /^\/admin/, /^\/login/, /^\/register/, /^\/reset-password/];

export function useMobileTabBar() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  return Boolean(user) && !hiddenOn.some((pattern) => pattern.test(pathname));
}

/** App-style bottom navigation for signed-in members on phones and small tablets. */
export function MobileTabBar() {
  const { profile } = useAuth();
  const { pathname, search } = useLocation();
  const visible = useMobileTabBar();
  if (!visible) return null;
  const tab = new URLSearchParams(search).get('tab') || 'overview';
  const isOwner = profile?.role === 'OWNER' || profile?.role === 'ADMIN';
  const items: { to: string; label: string; icon: LucideIcon; active: boolean }[] = [
    { to: '/', label: 'Home', icon: Home, active: pathname === '/' },
    { to: '/properties', label: 'Search', icon: Search, active: pathname === '/properties' },
    isOwner
      ? { to: '/dashboard?tab=listings', label: 'Listings', icon: Building2, active: pathname === '/dashboard' && tab === 'listings' }
      : { to: '/dashboard?tab=saved', label: 'Saved', icon: Heart, active: pathname === '/dashboard' && tab === 'saved' },
    { to: '/dashboard?tab=enquiries', label: 'Enquiries', icon: Inbox, active: pathname === '/dashboard' && tab === 'enquiries' },
    { to: '/dashboard', label: 'Account', icon: UserRound, active: pathname === '/dashboard' && !['listings', 'saved', 'enquiries'].includes(tab) || pathname === '/account-security' },
  ];
  return (
    <nav aria-label="Quick navigation" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {items.map(({ to, label, icon: Icon, active }) => (
          <li key={label}>
            <Link to={to} aria-current={active ? 'page' : undefined} className={`flex min-h-[60px] flex-col items-center justify-center gap-1 text-[11px] font-semibold ${active ? 'text-brand-strong' : 'text-muted'}`}>
              <span className={`grid h-7 w-12 place-items-center rounded-full transition-colors ${active ? 'bg-brand-soft' : ''}`}><Icon className="size-5" aria-hidden="true" fill={active && Icon === Heart ? 'currentColor' : 'none'} /></span>
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

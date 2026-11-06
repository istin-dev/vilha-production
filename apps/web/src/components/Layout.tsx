import {Notice} from './ui';
import { NavigationScroll } from './NavigationScroll';
import { Building2, ChevronDown, Eye, Gift, Heart, LayoutDashboard, LogOut, Mail, Megaphone, Menu, Plus, ShieldCheck, Ticket, UserRound, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { useConfig } from '../lib/hooks';
import { Brand } from './Brand';
import { CompareBar } from './CompareBar';
import { MobileTabBar, useMobileTabBar } from './MobileTabBar';
import { WelcomeSheet } from './WelcomeSheet';
import { captureReferral, claimReferral } from '../lib/referral';

// Plain-language navigation: each link is one complete intention.
const navLinks = [
  { to: '/properties?purpose=SALE&type=House', label: 'Buy a house', match: { purpose: 'SALE', type: 'House' } },
  { to: '/properties?purpose=RENT&type=House', label: 'Rent a house', match: { purpose: 'RENT', type: 'House' } },
  { to: '/properties?purpose=SALE&type=Plot', label: 'Buy land', match: { purpose: 'SALE', type: 'Plot' } },
  { to: '/plans', label: 'Plans', match: null },
  { to: '/demo', label: 'Demo', match: null },
];

const workspacePaths = ['/dashboard', '/admin', '/list-property'];

function useIsActive() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  return (link: (typeof navLinks)[number]) => {
    if (!link.match) return location.pathname === link.to;
    return location.pathname === '/properties' && params.get('purpose') === link.match.purpose && params.get('type') === link.match.type;
  };
}

function AccountMenu() {
  const { profile, user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname, location.search]);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  const name = profile?.name || user?.displayName || 'Account';
  const isOwner = profile?.role === 'OWNER' || profile?.role === 'ADMIN';
  return (
    <div className="relative" ref={ref}>
      <button type="button" className="flex items-center gap-2 rounded-full border border-line bg-white py-1 pl-1 pr-3 hover:border-ink" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)}>
        <span className="grid size-8 place-items-center rounded-full bg-ink text-sm font-bold text-white">{name.slice(0, 1).toUpperCase()}</span>
        <span className="hidden max-w-28 truncate text-sm font-semibold lg:block">{name.split(' ')[0]}</span>
        <ChevronDown className="size-4 text-muted" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-line bg-white shadow-[var(--shadow-pop)]" role="menu">
          <div className="border-b border-line px-4 py-3">
            <p className="truncate font-semibold">{name}</p>
            <p className="truncate text-sm text-muted">{profile?.email || user?.email}</p>
          </div>
          <div className="p-1.5">
            <MenuLink to="/dashboard" icon={LayoutDashboard} label="Dashboard" />
            <MenuLink to="/dashboard?tab=unlocked" icon={Eye} label="Unlocked properties" />
            <MenuLink to="/dashboard?tab=saved" icon={Heart} label="Saved properties" />
            <MenuLink to="/dashboard?tab=refer" icon={Gift} label="Refer & Earn" />
            {isOwner && <MenuLink to="/dashboard?tab=listings" icon={Building2} label="My listings" />}
            <MenuLink to="/dashboard?tab=enquiries" icon={Mail} label="Enquiries" />
            <MenuLink to="/dashboard?tab=access" icon={Ticket} label="My plan" />
            <MenuLink to="/account-security" icon={ShieldCheck} label="Account security" />
            <MenuLink to="/dashboard?tab=profile" icon={UserRound} label="Profile" />
            {profile?.role === 'ADMIN' && <MenuLink to="/admin" icon={ShieldCheck} label="Admin console" />}
          </div>
          <div className="border-t border-line p-1.5">
            <button type="button" role="menuitem" className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-danger hover:bg-danger-soft" onClick={async () => { await logout(); navigate('/'); }}>
              <LogOut className="size-4" />Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function MenuLink({ to, icon: Icon, label }: { to: string; icon: typeof Heart; label: string }) {
  return (
    <Link to={to} role="menuitem" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-ink hover:bg-canvas">
      <Icon className="size-4 text-muted" />{label}
    </Link>
  );
}

function Header() {
  const { user, profile, loading, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const isActive = useIsActive();
  const navigate = useNavigate();
  useEffect(() => setOpen(false), [location.pathname, location.search]);
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  return (
    <>
    <header className="sticky top-0 z-40 border-b border-line/80 bg-white/90 backdrop-blur-md supports-[backdrop-filter]:bg-white/80">
      <div className="container-x flex h-[var(--header-height)] items-center justify-between gap-4">
        <Link to="/" aria-label="Vilha home" className="shrink-0"><Brand /></Link>
        <nav className="hidden items-center lg:flex xl:gap-1" aria-label="Main">
          {navLinks.map((link) => (
            <Link
              key={link.label}
              to={link.to}
              aria-current={isActive(link) ? 'page' : undefined}
              className="whitespace-nowrap rounded-xl px-2.5 py-2 text-[15px] font-semibold text-muted transition-colors hover:bg-canvas hover:text-ink aria-[current=page]:text-ink aria-[current=page]:bg-canvas xl:px-3.5"
            >{link.label}</Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Link to="/list-property" className="btn btn-accent btn-sm hidden sm:inline-flex"><Plus />List property</Link>
          {loading ? <span className="size-10 rounded-full skeleton" aria-hidden="true" /> : user ? <AccountMenu /> : (
            <Link to="/login" state={{ from: location.pathname + location.search }} className="btn btn-ghost btn-sm hidden md:inline-flex">Log in</Link>
          )}
          <button type="button" className="icon-btn lg:hidden" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen(!open)}>
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>

      {open && (
        <div id="mobile-nav" className="fixed inset-x-0 bottom-0 top-[var(--header-height)] z-40 overflow-y-auto bg-white lg:hidden">
          <nav className="container-x flex flex-col gap-1 py-5" aria-label="Mobile">
            {navLinks.map((link) => (
              <Link key={link.label} to={link.to} className="rounded-2xl px-4 py-3.5 text-lg font-bold text-ink hover:bg-canvas">{link.label}</Link>
            ))}
            <NavLink to="/contact" className="rounded-2xl px-4 py-3.5 text-lg font-bold text-ink hover:bg-canvas">Contact</NavLink>
            <div className="my-3 h-px bg-line" />
            {user ? (
              <>
                <Link to="/dashboard" className="rounded-2xl px-4 py-3 font-semibold text-ink hover:bg-canvas">Dashboard</Link>
                <Link to="/dashboard?tab=saved" className="rounded-2xl px-4 py-3 font-semibold text-ink hover:bg-canvas">Saved properties</Link>
                <Link to="/dashboard?tab=refer" className="rounded-2xl px-4 py-3 font-semibold text-ink hover:bg-canvas">Refer & Earn</Link>
                <Link to="/dashboard?tab=access" className="rounded-2xl px-4 py-3 font-semibold text-ink hover:bg-canvas">My plan</Link>
                {profile?.role === 'ADMIN' && <Link to="/admin" className="rounded-2xl px-4 py-3 font-semibold text-ink hover:bg-canvas">Admin console</Link>}
                <button type="button" className="rounded-2xl px-4 py-3 text-left font-semibold text-danger hover:bg-danger-soft" onClick={async () => { await logout(); navigate('/'); }}>Sign out</button>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-3 px-1">
                <Link to="/login" className="btn btn-outline">Log in</Link>
                <Link to="/register" className="btn btn-primary">Create account</Link>
              </div>
            )}
            <Link to="/list-property" className="btn btn-accent btn-lg mt-4"><Plus />List your property</Link>
          </nav>
        </div>
      )}
    </>
  );
}

function Footer() {
  const { district } = useConfig();
  const year = new Date().getFullYear();
  return (
    <footer className="mt-auto bg-ink text-white/75">
      <div className="container-x py-14">
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div className="col-span-2 md:col-span-1">
            <Link to="/" aria-label="Vilha home"><Brand inverse tagline /></Link>
            <p className="mt-5 max-w-sm text-[15px] leading-relaxed">
              Houses for sale and rent, and land for sale across {district} district, listed directly by owners. No brokers in between.
            </p>
          </div>
          <FooterColumn title="Explore" links={[
            ['/properties?purpose=SALE&type=House', 'Houses for sale'],
            ['/properties?purpose=RENT&type=House', 'Houses for rent'],
            ['/properties?purpose=SALE&type=Plot', 'Land for sale'],
            ['/properties?free=true', 'Free to view'],
            ['/compare', 'Compare properties'],
            ['/demo', 'How Vilha works'],
          ]} />
          <FooterColumn title="Owners" links={[
            ['/list-property', 'List your property'],
            ['/dashboard?tab=listings', 'Manage listings'],
            ['/demo?guide=list', 'How to list (guide)'],
            ['/plans', 'Credit plans & prices'],
          ]} />
          <FooterColumn title="Company" links={[
            ['/about', 'About Vilha'],
            ['/contact', 'Help & contact'],
            ['/contact#grievance', 'Grievance & complaints'],
            ['/privacy', 'Privacy policy'],
            ['/terms', 'Terms of use'],
            ['/refund', 'Refund & cancellation'],
            ['/delivery', 'Service delivery'],
          ]} />
        </div>
        <div className="mt-12 flex flex-col gap-3 border-t border-white/10 pt-6 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p>© {year} Vilha. All rights reserved.</p>
          <p className="max-w-xl text-white/55">Listings are owner-submitted. Vilha does not inspect properties or verify legal ownership.</p>
        </div>
      </div>
    </footer>
  );
}

function FooterColumn({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <h2 className="text-sm font-bold uppercase tracking-[0.14em] text-white">{title}</h2>
      <ul className="mt-4 space-y-3 text-[15px]">
        {links.map(([to, label]) => <li key={label}><Link to={to} className="hover:text-white">{label}</Link></li>)}
      </ul>
    </div>
  );
}

/** Admin notice (Settings → Site notice) shown above the header on every page; visitors can hide it for this visit. */
function SiteNotice() {
  const { siteNotice } = useConfig();
  const key = siteNotice ? `vilha-notice-hidden:${siteNotice.text}` : '';
  const [hidden, setHidden] = useState(() => { try { return Boolean(key && sessionStorage.getItem(key)); } catch { return false; } });
  useEffect(() => { try { setHidden(Boolean(key && sessionStorage.getItem(key))); } catch { setHidden(false); } }, [key]);
  if (!siteNotice || hidden) return null;
  const warning = siteNotice.tone === 'warning';
  return (
    <div role="status" className={`border-b ${warning ? 'border-warning/20 bg-warning-soft text-warning' : 'border-info/20 bg-info-soft text-info'}`}>
      <div className="container-x flex items-start gap-3 py-2.5 text-sm font-semibold">
        <Megaphone aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <p className="min-w-0 flex-1 text-ink">{siteNotice.text}</p>
        <button type="button" className="-my-1 shrink-0 rounded-lg p-1 hover:bg-black/5" aria-label="Hide notice" onClick={() => { try { sessionStorage.setItem(key, '1'); } catch { /* storage blocked */ } setHidden(true); }}><X className="size-4" /></button>
      </div>
    </div>
  );
}

export function Layout() {
  const {profile,user,refreshAccess,token}=useAuth();
  const location = useLocation();
  // Invite links (?ref=CODE) are remembered, then linked to the new account after sign-up.
  useEffect(()=>{captureReferral(location.search);},[location.search]);
  useEffect(()=>{if(user&&profile)void claimReferral(token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[user?.uid,Boolean(profile)]);
  const refreshBalance=useRef(refreshAccess);refreshBalance.current=refreshAccess;
  useEffect(()=>{if(user)void refreshBalance.current();},[location.key,user?.uid]);
  useEffect(()=>{
    const resume=(event:PageTransitionEvent)=>{if(event.persisted&&user)void refreshBalance.current();};
    window.addEventListener('pageshow',resume);return()=>window.removeEventListener('pageshow',resume);
  },[user?.uid]);
  const isWorkspace = workspacePaths.some((path) => location.pathname.startsWith(path));
  const tabBar = useMobileTabBar();
  return (
    <div className={`flex min-h-dvh flex-col ${tabBar ? 'pb-[calc(60px+env(safe-area-inset-bottom))] lg:pb-0' : ''}`}>
      <a href="#main" className="skip-link sr-only-focusable">Skip to content</a>
      <SiteNotice />
      <Header />
      {location.pathname!=='/account-security'&&(profile?.emailVerified===false||profile?.adminMfaRequired&&!profile.mfaAuthenticated)&&<div className="container-x py-3"><Notice tone="warning">{profile.emailVerified===false?'Verify your email to list properties, unlock contacts and purchase credits.':'Complete administrator two-step verification.'} <Link className="link" to="/account-security">Open Account security</Link></Notice></div>}
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      {!isWorkspace && <Footer />}
      <CompareBar />
      <MobileTabBar />
      <WelcomeSheet />
      <NavigationScroll />
    </div>
  );
}

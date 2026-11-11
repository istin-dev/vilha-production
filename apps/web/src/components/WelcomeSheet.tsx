import { ArrowRight, Coins, Home, KeyRound, LandPlot, ListPlus, PlayCircle, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { useConfig } from '../lib/hooks';
import { Modal } from './ui';

const seenKey = (uid: string) => `vilha-welcome-seen:${uid}`;
/** Pages where a pop-up would interrupt a task in progress. */
const quietPaths = [/^\/list-property/, /^\/admin/, /^\/account-security/, /^\/login/, /^\/register/, /^\/reset-password/, /^\/plans/, /^\/demo/];

/** One-time "what would you like to do?" guide shown after a member's first sign-in on this device. */
export function WelcomeSheet() {
  const { ownerPackEnabled } = useConfig();
  const { user, profile, access } = useAuth();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!user || !profile || profile.role === 'ADMIN' || quietPaths.some((p) => p.test(pathname))) return;
    let seen = true;
    try { seen = localStorage.getItem(seenKey(user.uid)) === '1'; } catch { /* storage blocked: skip the guide */ }
    if (!seen) setOpen(true);
  }, [user, profile, pathname]);

  if (!open || !user || !profile) return null;
  const close = () => {
    try { localStorage.setItem(seenKey(user.uid), '1'); } catch { /* storage blocked */ }
    setOpen(false);
  };
  const firstName = (profile.name || 'there').split(' ')[0];
  const credits = access?.availableCredits;
  const choices: { to: string; label: string; hint: string; icon: LucideIcon }[] = [
    { to: '/properties?purpose=SALE&type=House', label: 'Buy a house', hint: 'Homes for sale', icon: Home },
    { to: '/properties?purpose=RENT&type=House', label: 'Rent a house', hint: 'Homes for rent', icon: KeyRound },
    { to: '/properties?purpose=SALE&type=Plot', label: 'Buy land', hint: 'Plots and farm land', icon: LandPlot },
    { to: '/list-property', label: 'List my property', hint: ownerPackEnabled ? 'Sell or rent it out' : 'Sell or rent it out, free', icon: ListPlus },
  ];

  return (
    <Modal title={`Welcome to Vilha, ${firstName}!`} description="What would you like to do today?" onClose={close}>
      <div className="grid grid-cols-2 gap-3">
        {choices.map(({ to, label, hint, icon: Icon }) => (
          <Link key={label} to={to} onClick={close} className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-4 transition-colors hover:border-brand active:bg-canvas">
            <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand-strong"><Icon className="size-5" aria-hidden="true" /></span>
            <span className="font-bold leading-tight text-ink">{label}</span>
            <span className="text-xs text-muted">{hint}</span>
          </Link>
        ))}
      </div>
      <div className="mt-4 flex gap-3 rounded-2xl bg-canvas p-4 text-sm leading-relaxed text-ink">
        <Coins className="mt-0.5 size-5 shrink-0 text-brand-strong" aria-hidden="true" />
        <p>{typeof credits === 'number' && credits > 0 ? <><strong>You have {credits} {credits === 1 ? 'credit' : 'credits'} to use.</strong> </> : null}Browsing is free. Unlocking a property’s full details, photos and owner contact uses the credits shown on it (usually 1). Properties marked FREE cost nothing.</p>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <Link to="/demo" onClick={close} className="inline-flex items-center gap-2 font-bold text-brand-strong"><PlayCircle className="size-5" aria-hidden="true" />Show me how it works</Link>
        <button type="button" className="btn btn-ghost btn-sm" onClick={close}>Skip for now<ArrowRight /></button>
      </div>
    </Modal>
  );
}

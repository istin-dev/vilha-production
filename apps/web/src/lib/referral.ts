import { api } from './api';

const KEY = 'vilha-referral';
const CODE = /^VILHA[A-Z0-9]{4,9}$/;
/** An invite link is remembered for 30 days on this device, until the visitor signs up. */
const KEEP_MS = 30 * 86_400_000;

/** Remembers a ?ref=CODE from an invite link (any page). */
export function captureReferral(search: string) {
  const code = new URLSearchParams(search).get('ref')?.trim().toUpperCase();
  if (!code || !CODE.test(code)) return;
  try { localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() })); } catch { /* storage blocked */ }
}

export function pendingReferral(): string | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved && CODE.test(saved.code) && Date.now() - saved.at < KEEP_MS) return saved.code;
    localStorage.removeItem(KEY);
  } catch { /* storage blocked */ }
  return null;
}

let claiming = false;
/**
 * After sign-in, links a brand-new account to the remembered code once. The server decides
 * whether it applies (new accounts only, no self-referrals); either way the code is then forgotten.
 */
export async function claimReferral(token: () => Promise<string | null | undefined>) {
  const code = pendingReferral();
  if (!code || claiming) return;
  claiming = true;
  try {
    await api('/v1/workspace/referral-claim', { method: 'POST', body: JSON.stringify({ code }) }, (await token()) ?? undefined);
  } catch { /* not eligible or invalid: nothing to do */ }
  finally {
    claiming = false;
    try { localStorage.removeItem(KEY); } catch { /* storage blocked */ }
  }
}

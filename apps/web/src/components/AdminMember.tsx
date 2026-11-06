import { Pencil } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../AuthContext';
import { api, errorMessage } from '../lib/api';
import { date, dateTime, money } from '../lib/format';
import { Modal, Notice, StatusBadge } from './ui';

type Detail = {
  member: { firebase_uid: string; email: string; display_name: string; phone: string | null; role: string; status: string; listing_restricted: number; created_at: string; deleted: boolean; available_credits: number };
  listings: { id: string; title: string; locality: string; state: string; price_minor: number; updated_at: string; featured_until: string | null; promoted_until: string | null; views: number; enquiries: number }[];
  payments: { id: string; created_at: string; status: string; amount_minor: number; refunded_minor: number; provider: string; order_id: string; plan_name: string }[];
  creditLots: { id: string; source: string; total: number; remaining: number; expires_at: string | null; revoked_at: string | null; created_at: string }[];
  adjustments: { id: string; delta: number; reason: string; created_at: string; actor_email: string | null }[];
  unlocks: { property_id: string; title: string; state: string; locked_at: string | null; unlocked_at: string }[];
  unlockCount: number;
  referredBy: { status: string; display_name: string; email: string } | null;
  referrals: { total: number; approved: number };
  reportsFiled: number;
  samePhone: { display_name: string; email: string }[];
};

const active = (until: string | null) => Boolean(until && until > new Date().toISOString());

/** Everything about one member on one screen, for phone support, plus name/phone corrections. */
export function AdminMember({ uid, onClose, onOpenListing, onChanged }: { uid: string; onClose: () => void; onOpenListing: (id: string) => void; onChanged: () => unknown }) {
  const { token } = useAuth();
  const [data, setData] = useState<Detail | null>(null), [error, setError] = useState('');
  const [editing, setEditing] = useState(false), [form, setForm] = useState({ name: '', phone: '' }), [busy, setBusy] = useState(false), [saved, setSaved] = useState('');
  const load = useCallback(async () => {
    try { const result = await api<Detail>(`/v1/manage/members/${encodeURIComponent(uid)}`, {}, (await token()) ?? undefined); setData(result); setForm({ name: result.member.display_name, phone: result.member.phone ?? '' }); }
    catch (e) { setError(errorMessage(e)); }
  }, [token, uid]);
  useEffect(() => { void load(); }, [load]);

  const save = async (event: FormEvent) => {
    event.preventDefault(); if (!data) return;
    setBusy(true); setError(''); setSaved('');
    try {
      const body: Record<string, string> = {};
      if (form.name.trim() !== data.member.display_name) body.name = form.name;
      if (form.phone.trim() !== (data.member.phone ?? '')) body.phone = form.phone;
      if (!Object.keys(body).length) { setEditing(false); return; }
      const result = await api<{ phoneUsedByOthers: number }>(`/v1/manage/members/${encodeURIComponent(uid)}/profile`, { method: 'PATCH', body: JSON.stringify(body) }, (await token()) ?? undefined);
      setSaved(result.phoneUsedByOthers ? `Saved. Note: ${result.phoneUsedByOthers} other account${result.phoneUsedByOthers === 1 ? ' uses' : 's use'} this mobile number.` : 'Saved.');
      setEditing(false); await load(); onChanged();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  const m = data?.member;
  return (
    <Modal variant="drawer" title={m ? m.display_name : 'Member'} description={m ? `${m.email} · joined ${date(m.created_at)}` : undefined} onClose={() => { if (!busy) onClose(); }}>
      {error && <Notice tone="error" className="mb-4">{error}</Notice>}
      {saved && <Notice tone="success" className="mb-4" onDismiss={() => setSaved('')}>{saved}</Notice>}
      {!data ? !error && <p className="text-muted"><span className="spinner" /> Loading member…</p> : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2"><StatusBadge value={m!.role} /><StatusBadge value={m!.status} />{Boolean(m!.listing_restricted) && <span className="badge badge-warning">Listing stopped</span>}{m!.deleted && <span className="badge badge-danger">Deleted</span>}</div>

          <section className="rounded-2xl border border-line p-4">
            {editing ? (
              <form className="grid gap-4" onSubmit={save}>
                <label><span className="label">Name</span><input className="field" required minLength={2} maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
                <label><span className="label">Mobile number</span><input className="field" inputMode="tel" maxLength={16} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="10-digit mobile" /><span className="help">Shown to customers who unlock this member's listings. Leave empty to remove it.</span></label>
                <div className="flex justify-end gap-2"><button type="button" className="btn btn-outline" disabled={busy} onClick={() => { setEditing(false); setForm({ name: m!.display_name, phone: m!.phone ?? '' }); }}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy && <span className="spinner" />}Save</button></div>
              </form>
            ) : (
              <div className="flex flex-wrap items-start justify-between gap-3">
                <dl className="grid gap-2 text-sm">
                  <div><dt className="inline font-semibold text-muted">Mobile: </dt><dd className="inline font-semibold">{m!.phone ? `+91 ${m!.phone}` : 'Not added'}</dd></div>
                  <div><dt className="inline font-semibold text-muted">Credits available: </dt><dd className="inline font-semibold">{m!.role === 'ADMIN' ? 'Not used' : m!.available_credits}</dd></div>
                  <div><dt className="inline font-semibold text-muted">Unlocked properties: </dt><dd className="inline font-semibold">{data.unlockCount}</dd></div>
                  <div><dt className="inline font-semibold text-muted">Referred by: </dt><dd className="inline font-semibold">{data.referredBy ? `${data.referredBy.display_name} (${data.referredBy.status.toLowerCase()})` : '—'}</dd></div>
                  <div><dt className="inline font-semibold text-muted">Owners referred: </dt><dd className="inline font-semibold">{data.referrals.total} ({data.referrals.approved} approved)</dd></div>
                  {data.reportsFiled > 0 && <div><dt className="inline font-semibold text-muted">Listings reported: </dt><dd className="inline font-semibold">{data.reportsFiled}</dd></div>}
                </dl>
                {!m!.deleted && <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing(true)}><Pencil />Edit name or mobile</button>}
              </div>
            )}
            {data.samePhone.length > 0 && <Notice tone="warning" className="mt-3">This mobile number is also used by {data.samePhone.map((u) => `${u.display_name} (${u.email})`).join(', ')}. Referrals need a mobile number no other account uses.</Notice>}
          </section>

          <section>
            <h3 className="text-sm font-bold uppercase tracking-wider text-muted">Listings ({data.listings.length})</h3>
            {data.listings.length ? <ul className="mt-2 divide-y divide-line rounded-2xl border border-line">{data.listings.map((l) => (
              <li key={l.id}><button type="button" className="flex w-full flex-wrap items-center justify-between gap-2 p-3 text-left hover:bg-canvas" onClick={() => onOpenListing(l.id)}>
                <span className="min-w-0"><span className="block truncate font-semibold">{l.title}</span><span className="text-xs text-muted">{l.locality} · {money(l.price_minor)} · {l.views} views · {l.enquiries} enquiries</span></span>
                <span className="flex gap-1.5">{active(l.featured_until) && <span className="badge bg-[#f5b301] text-ink">Featured</span>}{!active(l.featured_until) && active(l.promoted_until) && <span className="badge badge-dark">Promoted</span>}<StatusBadge value={l.state} /></span>
              </button></li>
            ))}</ul> : <p className="mt-2 text-sm text-muted">No listings.</p>}
          </section>

          <section>
            <h3 className="text-sm font-bold uppercase tracking-wider text-muted">Payments ({data.payments.length})</h3>
            {data.payments.length ? <ul className="mt-2 divide-y divide-line rounded-2xl border border-line">{data.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <span><span className="font-semibold">{p.plan_name}</span> · {money(p.amount_minor)}{p.refunded_minor ? ` (refunded ${money(p.refunded_minor)})` : ''}<span className="block text-xs text-muted">{dateTime(p.created_at)} · {p.provider} · {p.order_id}</span></span>
                <StatusBadge value={p.status} />
              </li>
            ))}</ul> : <p className="mt-2 text-sm text-muted">No payments.</p>}
          </section>

          {m!.role !== 'ADMIN' && <section>
            <h3 className="text-sm font-bold uppercase tracking-wider text-muted">Credits history</h3>
            <ul className="mt-2 divide-y divide-line rounded-2xl border border-line text-sm">
              {data.creditLots.map((l) => <li key={l.id} className="flex flex-wrap justify-between gap-2 p-3"><span>{l.source === 'INITIAL' ? 'Welcome credits' : 'Credit pack'} · {l.remaining} of {l.total} left</span><span className="text-muted">{l.revoked_at ? 'Cancelled' : l.expires_at ? `${l.expires_at < new Date().toISOString() ? 'Expired' : 'Expires'} ${date(l.expires_at)}` : 'No expiry'} · {date(l.created_at)}</span></li>)}
              {data.adjustments.map((a) => <li key={a.id} className="flex flex-wrap justify-between gap-2 p-3"><span>Admin {a.delta > 0 ? `added ${a.delta}` : `removed ${-a.delta}`} · {a.reason}</span><span className="text-muted">{a.actor_email} · {date(a.created_at)}</span></li>)}
              {!data.creditLots.length && !data.adjustments.length && <li className="p-3 text-muted">No credit records.</li>}
            </ul>
          </section>}

          {data.unlocks.length > 0 && <section>
            <h3 className="text-sm font-bold uppercase tracking-wider text-muted">Recent unlocks ({data.unlockCount})</h3>
            <ul className="mt-2 divide-y divide-line rounded-2xl border border-line text-sm">{data.unlocks.map((u) => (
              <li key={u.property_id}><button type="button" className="flex w-full flex-wrap justify-between gap-2 p-3 text-left hover:bg-canvas" onClick={() => onOpenListing(u.property_id)}><span className="font-semibold">{u.title}</span><span className="text-muted">{u.locked_at ? 'Locked by admin · ' : ''}{date(u.unlocked_at)}</span></button></li>
            ))}</ul>
          </section>}
        </div>
      )}
    </Modal>
  );
}

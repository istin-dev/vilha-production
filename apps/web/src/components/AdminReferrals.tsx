import { Check, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { api, errorMessage } from '../lib/api';
import { date } from '../lib/format';
import { rewardName } from './ReferEarn';
import { ErrorState, Modal, Notice, PageLoader } from './ui';

type Checks = { hasApprovedListing: boolean; hasPhone: boolean; phoneUnique: boolean; notReferrersPhone: boolean; accountActive: boolean };
type Referral = { id: string; status: 'PENDING' | 'ELIGIBLE' | 'APPROVED' | 'REJECTED'; status_reason: string | null; registered_at: string; decided_at: string | null; referral_code: string;
  referrer_uid: string; referrer_name: string; referrer_email: string; referred_name: string; referred_email: string; referred_phone: string | null;
  submitted_listings: number; approved_listings: number; checks: Checks; eligible: boolean };
type Referrer = { owner_uid: string; referral_code: string; is_active: number; display_name: string; email: string; approved: number; pending: number; rejected: number; total: number; rewards: number };
type Reward = { id: string; owner_name: string; owner_email: string; reward_type: 'PROMOTED_LISTING' | 'FEATURED_LISTING'; referrals_required: number; status: string; earned_at: string; expires_at: string | null; redeemed_at: string | null; promotion_ends_at: string | null; redeemed_title: string | null; redeemed_slug: string | null; revoked_reason: string | null };
type Milestone = { id: string; referrals_required: number; reward_type: 'PROMOTED_LISTING' | 'FEATURED_LISTING'; promotion_days: number; redeem_within_days: number | null; active: number };
type Data = { referrals: Referral[]; referrers: Referrer[]; rewards: Reward[]; milestones: Milestone[] };
type Action = { title: string; description: string; label: string; needsReason: boolean; run: (reason: string) => Promise<void> };

const views = [['referrals', 'Referrals'], ['owners', 'Referring owners'], ['rewards', 'Rewards'], ['milestones', 'Reward settings']] as const;
const statusTone: Record<string, string> = { PENDING: 'bg-canvas text-muted', ELIGIBLE: 'bg-[#fff4dc] text-[#8a5a00]', APPROVED: 'bg-success-soft text-success', REJECTED: 'bg-danger-soft text-danger', AVAILABLE: 'bg-success-soft text-success', REDEEMED: 'bg-brand-soft text-brand-strong', EXPIRED: 'bg-canvas text-muted', REVOKED: 'bg-danger-soft text-danger' };
const statusLabel: Record<string, string> = { PENDING: 'Waiting for listing', ELIGIBLE: 'Ready to review', APPROVED: 'Approved', REJECTED: 'Rejected', AVAILABLE: 'Available', REDEEMED: 'Used', EXPIRED: 'Expired', REVOKED: 'Cancelled' };
const Pill = ({ value }: { value: string }) => <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${statusTone[value] ?? 'bg-canvas'}`}>{statusLabel[value] ?? value}</span>;
const checkLabels: [keyof Checks, string][] = [['hasApprovedListing', 'Approved listing'], ['hasPhone', 'Mobile number'], ['phoneUnique', 'Unique mobile'], ['notReferrersPhone', 'Not referrer’s mobile'], ['accountActive', 'Account active']];

export function AdminReferrals() {
  const { token } = useAuth();
  const [view, setView] = useState<(typeof views)[number][0]>('referrals');
  const [filter, setFilter] = useState('ELIGIBLE');
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Partial<Milestone> | null>(null);

  const load = useCallback(async () => {
    setError('');
    try { setData(await api<Data>('/v1/manage/referrals', {}, await token())); } catch (e) { setError(errorMessage(e)); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  const call = async (path: string, method: string, body: unknown, success: string) => {
    await api(path, { method, body: JSON.stringify(body) }, await token());
    setMessage(success);
    await load();
  };
  const runAction = async () => {
    if (!action) return;
    setBusy(true); setError('');
    try { await action.run(reason.trim()); setAction(null); setReason(''); } catch (e) { setError(errorMessage(e)); setAction(null); }
    finally { setBusy(false); }
  };
  const decide = (r: Referral, status: 'APPROVED' | 'REJECTED' | 'PENDING') => setAction({
    title: status === 'APPROVED' ? `Approve referral of ${r.referred_name}?` : status === 'REJECTED' ? `Reject referral of ${r.referred_name}?` : `Move ${r.referred_name} back to pending?`,
    description: status === 'APPROVED' ? `This counts towards ${r.referrer_name}’s rewards. Any reward they reach is issued automatically.` : status === 'REJECTED' ? 'It will not count. The referrer sees the reason. Rewards already issued stay until you cancel them under Rewards.' : 'It will stop counting until approved again. Rewards already issued stay until you cancel them under Rewards.',
    label: status === 'APPROVED' ? 'Approve' : status === 'REJECTED' ? 'Reject' : 'Move to pending',
    needsReason: status !== 'APPROVED',
    run: (text) => call(`/v1/manage/referrals/${encodeURIComponent(r.id)}`, 'PATCH', { status, reason: text || undefined }, status === 'APPROVED' ? 'Referral approved.' : status === 'REJECTED' ? 'Referral rejected.' : 'Referral moved to pending.'),
  });

  if (error && !data) return <div className="rounded-2xl border border-line bg-white"><ErrorState message={error} onRetry={load} /></div>;
  if (!data) return <PageLoader label="Loading referrals…" />;
  const counts = Object.fromEntries(['PENDING', 'ELIGIBLE', 'APPROVED', 'REJECTED'].map((s) => [s, data.referrals.filter((r) => r.status === s).length]));
  const rows = filter ? data.referrals.filter((r) => r.status === filter) : data.referrals;

  return (
    <section className="space-y-5">
      <div>
        <p className="text-sm text-muted">Owners invite other owners. A referral becomes “Ready to review” when the new owner has an approved listing. Only approved referrals count towards rewards. Every decision is recorded in the audit log.</p>
      </div>
      {error && <Notice tone="error" onDismiss={() => setError('')}>{error}</Notice>}
      {message && <Notice tone="success" onDismiss={() => setMessage('')}>{message}</Notice>}
      <div className="scrollbar-none -mx-1 flex gap-2 overflow-x-auto px-1" role="tablist" aria-label="Referral views">
        {views.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)} className="shrink-0 rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-muted aria-selected:border-ink aria-selected:bg-ink aria-selected:text-white">
            {label}{id === 'referrals' && counts.ELIGIBLE ? ` (${counts.ELIGIBLE} to review)` : ''}
          </button>
        ))}
      </div>

      {view === 'referrals' && (
        <>
          <div className="flex flex-wrap gap-2">
            {[['ELIGIBLE', 'Ready to review'], ['PENDING', 'Waiting for listing'], ['APPROVED', 'Approved'], ['REJECTED', 'Rejected'], ['', 'All']].map(([value, label]) => (
              <button key={label} type="button" aria-pressed={filter === value} onClick={() => setFilter(value!)} className="rounded-lg border border-line px-3 py-1.5 text-sm font-semibold text-muted aria-pressed:border-ink aria-pressed:text-ink">{label}{value ? ` (${counts[value!]})` : ''}</button>
            ))}
          </div>
          {rows.length ? (
            <ul className="space-y-3">
              {rows.map((r) => (
                <li key={r.id} className="rounded-2xl border border-line bg-white p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-ink">{r.referred_name} <span className="font-normal text-muted">invited by</span> {r.referrer_name}</p>
                      <p className="mt-0.5 break-all text-sm text-muted">{r.referred_email} · {r.referred_phone ? `+91 ${r.referred_phone}` : 'No mobile'} · joined {date(r.registered_at)} · code {r.referral_code}</p>
                      <p className="mt-0.5 text-sm text-muted">Listings: {r.submitted_listings} submitted, {r.approved_listings} approved · referrer {r.referrer_email}</p>
                    </div>
                    <Pill value={r.status} />
                  </div>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {checkLabels.map(([key, label]) => (
                      <li key={key} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${r.checks[key] ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}>{r.checks[key] ? <Check className="size-3.5" /> : <X className="size-3.5" />}{label}</li>
                    ))}
                  </ul>
                  {r.status_reason && <p className="mt-2 text-sm text-muted">Reason: {r.status_reason}</p>}
                  <div className="mt-4 flex flex-wrap gap-2">
                    {r.status !== 'APPROVED' && <button type="button" className="btn btn-primary btn-sm" disabled={!r.eligible} title={r.eligible ? undefined : 'All checks must pass first'} onClick={() => decide(r, 'APPROVED')}>Approve</button>}
                    {r.status !== 'REJECTED' && <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => decide(r, 'REJECTED')}>Reject</button>}
                    {(r.status === 'APPROVED' || r.status === 'REJECTED') && <button type="button" className="btn btn-outline btn-sm" onClick={() => decide(r, 'PENDING')}>Move to pending</button>}
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="rounded-2xl border border-dashed border-line bg-white p-6 text-center text-sm text-muted">No referrals here.</p>}
        </>
      )}

      {view === 'owners' && (
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th>Owner</th><th>Code</th><th>Approved</th><th>Pending</th><th>Rejected</th><th>Rewards</th><th>Code status</th></tr></thead>
            <tbody>{data.referrers.map((o) => (
              <tr key={o.owner_uid}>
                <td><strong>{o.display_name}</strong><small>{o.email}</small></td>
                <td className="font-mono">{o.referral_code}</td><td>{o.approved}</td><td>{o.pending}</td><td>{o.rejected}</td><td>{o.rewards}</td>
                <td><button type="button" className={`btn btn-sm ${o.is_active ? 'btn-danger-outline' : 'btn-outline'}`} onClick={() => setAction({
                  title: o.is_active ? `Pause ${o.display_name}’s referral code?` : `Turn ${o.display_name}’s referral code back on?`,
                  description: o.is_active ? 'New sign-ups with this code will not be linked. Existing referrals are kept.' : 'New sign-ups with this code will be linked again.',
                  label: o.is_active ? 'Pause code' : 'Turn on', needsReason: false,
                  run: () => call(`/v1/manage/referral-codes/${encodeURIComponent(o.owner_uid)}`, 'PATCH', { active: !o.is_active }, o.is_active ? 'Referral code paused.' : 'Referral code turned on.'),
                })}>{o.is_active ? 'Pause' : 'Turn on'}</button></td>
              </tr>
            ))}</tbody>
          </table>
          {!data.referrers.length && <p className="p-6 text-center text-sm text-muted">No owner has opened Refer & Earn yet.</p>}
        </div>
      )}

      {view === 'rewards' && (
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th>Owner</th><th>Reward</th><th>Status</th><th>Earned</th><th>Use by / used</th><th>Listing</th><th></th></tr></thead>
            <tbody>{data.rewards.map((w) => (
              <tr key={w.id}>
                <td><strong>{w.owner_name}</strong><small>{w.owner_email}</small></td>
                <td>{rewardName(w.reward_type)}<small>{w.referrals_required} referrals</small></td>
                <td><Pill value={w.status} />{w.revoked_reason && <small>{w.revoked_reason}</small>}</td>
                <td>{date(w.earned_at)}</td>
                <td>{w.status === 'REDEEMED' ? <>{date(w.redeemed_at)}<small>Active until {date(w.promotion_ends_at)}</small></> : w.expires_at ? date(w.expires_at) : 'No expiry'}</td>
                <td>{w.redeemed_title ? (w.redeemed_slug ? <Link className="link" to={`/properties/${w.redeemed_slug}`}>{w.redeemed_title}</Link> : w.redeemed_title) : '—'}</td>
                <td>{(w.status === 'AVAILABLE' || w.status === 'REDEEMED') && <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => setAction({
                  title: 'Cancel this reward?', description: w.status === 'REDEEMED' ? 'The promotion on the listing ends now.' : 'The owner will no longer be able to use it.', label: 'Cancel reward', needsReason: true,
                  run: (text) => call(`/v1/manage/rewards/${encodeURIComponent(w.id)}`, 'PATCH', { action: 'REVOKE', reason: text }, 'Reward cancelled.'),
                })}>Cancel</button>}</td>
              </tr>
            ))}</tbody>
          </table>
          {!data.rewards.length && <p className="p-6 text-center text-sm text-muted">No rewards issued yet.</p>}
        </div>
      )}

      {view === 'milestones' && (
        <div className="space-y-3">
          <p className="text-sm text-muted">Changes apply to rewards issued from now on. Rewards already issued keep their terms. Each owner gets each milestone reward once.</p>
          <ul className="grid gap-3 md:grid-cols-2">
            {data.milestones.map((m) => (
              <li key={m.id} className="rounded-2xl border border-line bg-white p-5">
                <div className="flex items-start justify-between gap-3"><p className="font-bold text-ink">{m.referrals_required} referrals → {rewardName(m.reward_type)}</p><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${m.active ? 'bg-success-soft text-success' : 'bg-canvas text-muted'}`}>{m.active ? 'Active' : 'Off'}</span></div>
                <p className="mt-2 text-sm text-muted">Promotion lasts {m.promotion_days} days · {m.redeem_within_days ? `use within ${m.redeem_within_days} days` : 'no expiry'}</p>
                <button type="button" className="btn btn-outline btn-sm mt-4" onClick={() => setEditing(m)}>Edit</button>
              </li>
            ))}
          </ul>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing({ referrals_required: 10, reward_type: 'FEATURED_LISTING', promotion_days: 30, redeem_within_days: 90, active: 1 })}>Add milestone</button>
        </div>
      )}

      {action && (
        <Modal title={action.title} description={action.description} onClose={() => { if (!busy) { setAction(null); setReason(''); } }}
          footer={<><button type="button" className="btn btn-ghost" disabled={busy} onClick={() => { setAction(null); setReason(''); }}>Back</button><button type="button" className="btn btn-primary" disabled={busy || (action.needsReason && reason.trim().length < 5)} onClick={runAction}>{busy && <span className="spinner" />}{action.label}</button></>}>
          {action.needsReason ? <label><span className="label">Reason (shown in the audit log)</span><textarea className="field !min-h-24" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="At least 5 characters" /></label> : <p className="text-sm text-muted">This is recorded in the audit log.</p>}
        </Modal>
      )}

      {editing && (
        <Modal title={editing.id ? 'Edit milestone' : 'Add milestone'} onClose={() => { if (!busy) setEditing(null); }}
          footer={<><button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setEditing(null)}>Cancel</button><button type="button" className="btn btn-primary" disabled={busy} onClick={async () => {
            setBusy(true); setError('');
            const body = { referralsRequired: Number(editing.referrals_required), rewardType: editing.reward_type, promotionDays: Number(editing.promotion_days), redeemWithinDays: editing.redeem_within_days ? Number(editing.redeem_within_days) : null, active: Boolean(editing.active) };
            try { await call(editing.id ? `/v1/manage/referral-milestones/${encodeURIComponent(editing.id)}` : '/v1/manage/referral-milestones', editing.id ? 'PATCH' : 'POST', body, 'Milestone saved.'); setEditing(null); } catch (e) { setError(errorMessage(e)); setEditing(null); }
            finally { setBusy(false); }
          }}>{busy && <span className="spinner" />}Save</button></>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label><span className="label">Successful referrals needed</span><input className="field" type="number" min={1} max={1000} value={editing.referrals_required ?? ''} onChange={(e) => setEditing({ ...editing, referrals_required: Number(e.target.value) })} /></label>
            <label><span className="label">Reward</span><select className="field" value={editing.reward_type} onChange={(e) => setEditing({ ...editing, reward_type: e.target.value as Milestone['reward_type'] })}><option value="PROMOTED_LISTING">Free Promotional Listing</option><option value="FEATURED_LISTING">Featured Property Promotion</option></select></label>
            <label><span className="label">Promotion length (days)</span><input className="field" type="number" min={1} max={365} value={editing.promotion_days ?? ''} onChange={(e) => setEditing({ ...editing, promotion_days: Number(e.target.value) })} /></label>
            <label><span className="label">Must be used within (days)</span><input className="field" type="number" min={1} max={3650} placeholder="Empty = no expiry" value={editing.redeem_within_days ?? ''} onChange={(e) => setEditing({ ...editing, redeem_within_days: e.target.value ? Number(e.target.value) : null })} /></label>
            <label className="flex items-center gap-3 sm:col-span-2"><input type="checkbox" className="checkbox !mt-0" checked={Boolean(editing.active)} onChange={(e) => setEditing({ ...editing, active: e.target.checked ? 1 : 0 })} /><span className="font-semibold">Active</span></label>
          </div>
        </Modal>
      )}
    </section>
  );
}

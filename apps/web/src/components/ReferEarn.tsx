import { Award, CalendarClock, Check, CheckCircle2, Copy, Gift, Megaphone, MessageCircle, Share2, Sparkles, Star, Users, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { api, errorMessage } from '../lib/api';
import { date } from '../lib/format';
import { useConfig } from '../lib/hooks';
import { EmptyState, ErrorState, Modal, Notice, PageLoader } from './ui';

type Milestone = { referrals_required: number; reward_type: RewardType; promotion_days: number; redeem_within_days: number | null };
type RewardType = 'PROMOTED_LISTING' | 'FEATURED_LISTING';
type Reward = { id: string; reward_type: RewardType; referrals_required: number; promotion_days: number; status: 'AVAILABLE' | 'REDEEMED' | 'EXPIRED' | 'REVOKED'; earned_at: string; expires_at: string | null; redeemed_at: string | null; promotion_ends_at: string | null; revoked_reason: string | null; redeemed_title: string | null; redeemed_slug: string | null };
type History = { id: string; name: string; registeredAt: string; status: 'PENDING' | 'ELIGIBLE' | 'APPROVED' | 'REJECTED'; reason: string | null; counted: boolean };
type Listing = { id: string; title: string; locality: string; promoted_until: string | null; featured_until: string | null };
type Data = { code: string; active: boolean; link: string; summary: { successful: number; pending: number; rejected: number; rewardsEarned: number; rewardsAvailable: number }; milestones: Milestone[]; history: History[]; rewards: Reward[]; listings: Listing[] };

export const rewardName = (type: RewardType) => (type === 'FEATURED_LISTING' ? 'Featured Property Promotion' : 'Free Promotional Listing');
const rewardIcon = (type: RewardType): LucideIcon => (type === 'FEATURED_LISTING' ? Star : Megaphone);
const rewardEffect = (type: RewardType, days: number) => (type === 'FEATURED_LISTING' ? `Your listing shows first in search with a “Featured” badge for ${days} days.` : `Your listing shows near the top of search with a “Promoted” badge for ${days} days.`);
const statusInfo: Record<History['status'], { label: string; tone: string }> = {
  PENDING: { label: 'Waiting for listing', tone: 'bg-canvas text-muted' },
  ELIGIBLE: { label: 'Under review', tone: 'bg-[#fff4dc] text-[#8a5a00]' },
  APPROVED: { label: 'Approved', tone: 'bg-success-soft text-success' },
  REJECTED: { label: 'Rejected', tone: 'bg-danger-soft text-danger' },
};
const rewardStatus: Record<Reward['status'], { label: string; tone: string }> = {
  AVAILABLE: { label: 'Ready to use', tone: 'bg-success-soft text-success' },
  REDEEMED: { label: 'Used', tone: 'bg-brand-soft text-brand-strong' },
  EXPIRED: { label: 'Expired', tone: 'bg-canvas text-muted' },
  REVOKED: { label: 'Cancelled', tone: 'bg-danger-soft text-danger' },
};

export function ReferEarn() {
  const { ownerPackEnabled } = useConfig();
  const { token } = useAuth();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(false);
  const [redeeming, setRedeeming] = useState<Reward | null>(null);
  const [propertyId, setPropertyId] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try { setData(await api<Data>('/v1/workspace/referrals', {}, await token())); } catch (e) { setError(errorMessage(e)); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  if (error && !data) return <div className="rounded-2xl border border-line bg-white"><ErrorState message={error} onRetry={load} title="Refer & Earn could not load" /></div>;
  if (!data) return <PageLoader label="Loading Refer & Earn…" />;

  const shareText = `I list my property on Vilha.in. Owners can list houses and land in Villupuram${ownerPackEnabled ? '' : ' for free'} and reach buyers and tenants directly. Join with my link: ${data.link}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(data.link); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { setNotice('Copy did not work. Press and hold the link to copy it.'); }
  };
  const share = async () => {
    if (navigator.share) await navigator.share({ title: 'Join Vilha', text: shareText }).catch(() => undefined);
    else await copy();
  };

  // Progress towards the next active milestone.
  const done = data.summary.successful;
  const next = data.milestones.find((m) => m.referrals_required > done);
  const reached = [...data.milestones].reverse().find((m) => m.referrals_required <= done);
  const target = next?.referrals_required ?? reached?.referrals_required ?? 1;
  const percent = Math.min(100, Math.round((done / target) * 100));
  const available = data.rewards.filter((r) => r.status === 'AVAILABLE');

  const redeem = async () => {
    if (!redeeming || !propertyId) return;
    setBusy(true);
    try {
      await api(`/v1/workspace/rewards/${encodeURIComponent(redeeming.id)}/redeem`, { method: 'POST', body: JSON.stringify({ propertyId }) }, await token());
      setNotice(`${rewardName(redeeming.reward_type)} is now active on your listing.`);
      setRedeeming(null); setPropertyId('');
      await load();
    } catch (e) { setError(errorMessage(e)); setRedeeming(null); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-6">
      {notice && <Notice tone="success" onDismiss={() => setNotice('')}>{notice}</Notice>}
      {error && <Notice tone="error" onDismiss={() => setError('')}>{error}</Notice>}

      {/* Share */}
      <section className="relative overflow-hidden rounded-[22px] bg-ink p-6 text-white sm:p-8">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_90%_0%,rgba(45,212,191,.35),transparent_50%)]" aria-hidden="true" />
        <div className="relative">
          <p className="inline-flex items-center gap-2 text-sm font-bold uppercase tracking-[0.14em] text-[#7ee0d2]"><Gift className="size-4" aria-hidden="true" />Refer & Earn</p>
          <h2 className="mt-3 text-2xl font-extrabold leading-tight text-white sm:text-3xl">Invite owners. Earn free promotions.</h2>
          <p className="mt-2 max-w-xl text-white/75">When owners you invite list a property and it’s approved, you move closer to free promotions for your own listings.</p>
          {!data.active && <Notice tone="warning" className="mt-4">Your referral code has been paused by the Vilha team. Contact support for help.</Notice>}
          <div className="mt-6 rounded-2xl bg-white/10 p-4 ring-1 ring-white/15">
            <p className="text-xs font-semibold uppercase tracking-wider text-white/60">Your referral code</p>
            <p className="mt-1 font-mono text-2xl font-extrabold tracking-[0.12em] text-white">{data.code}</p>
            <p className="mt-2 break-all text-sm text-white/75">{data.link}</p>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            <button type="button" className="btn bg-white text-ink hover:bg-white/90" onClick={copy}>{copied ? <Check /> : <Copy />}{copied ? 'Link copied' : 'Copy link'}</button>
            <a className="btn bg-[#1fa855] text-white hover:bg-[#178f47]" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer"><MessageCircle />Share on WhatsApp</a>
            <button type="button" className="btn bg-white/10 text-white hover:bg-white/20" onClick={share}><Share2 />More ways to share</button>
          </div>
        </div>
      </section>

      {/* Overview */}
      <section aria-label="Referral overview" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Successful referrals', value: data.summary.successful, icon: CheckCircle2 },
          { label: 'Pending referrals', value: data.summary.pending, icon: CalendarClock },
          { label: 'Rewards earned', value: data.summary.rewardsEarned, icon: Award },
          { label: 'Rewards to use', value: data.summary.rewardsAvailable, icon: Gift },
        ].map(({ label, value, icon: Icon }) => (
          <div key={label} className="rounded-2xl border border-line bg-white p-4">
            <p className="flex items-center justify-between gap-2 text-[13px] font-semibold text-muted">{label}<Icon className="size-4 shrink-0 text-brand-strong" aria-hidden="true" /></p>
            <p className="mt-2 text-[28px] font-extrabold leading-none text-ink">{value}</p>
          </div>
        ))}
      </section>

      {/* Progress */}
      <section className="rounded-[22px] border border-line bg-white p-6" aria-labelledby="referral-progress">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h3 id="referral-progress" className="text-lg font-bold">Your progress</h3>
          <p className="text-sm font-bold text-ink"><span className="text-2xl">{done}</span> / {target} successful referrals</p>
        </div>
        <div className="relative mt-4 h-3 rounded-full bg-canvas" role="progressbar" aria-valuemin={0} aria-valuemax={target} aria-valuenow={Math.min(done, target)} aria-label="Successful referrals towards the next reward">
          <div className="h-3 rounded-full bg-gradient-to-r from-brand to-brand-strong transition-[width] duration-500" style={{ width: `${percent}%` }} />
        </div>
        <ol className="mt-5 grid gap-3 sm:grid-cols-2">
          {data.milestones.map((m) => {
            const unlocked = done >= m.referrals_required;
            const Icon = rewardIcon(m.reward_type);
            return (
              <li key={m.referrals_required} className={`flex gap-3 rounded-2xl border p-4 ${unlocked ? 'border-success/40 bg-success-soft' : 'border-line'}`}>
                <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${unlocked ? 'bg-success text-white' : 'bg-canvas text-muted'}`}>{unlocked ? <Check className="size-5" /> : <Icon className="size-5" />}</span>
                <span>
                  <span className="block font-bold text-ink">{m.referrals_required} owners → {rewardName(m.reward_type)}</span>
                  <span className="mt-0.5 block text-sm text-muted">{rewardEffect(m.reward_type, m.promotion_days)}</span>
                </span>
              </li>
            );
          })}
        </ol>
        <p className="mt-4 flex items-start gap-2 text-[15px] font-semibold text-ink">
          <Sparkles className="mt-0.5 size-5 shrink-0 text-brand-strong" aria-hidden="true" />
          {reached && <>Congratulations! You have unlocked {rewardName(reached.reward_type)}. </>}
          {next ? <>Next reward: {rewardName(next.reward_type)} at {next.referrals_required} referrals ({next.referrals_required - done} to go).</> : reached ? 'You have reached every reward.' : 'Invite owners to start earning rewards.'}
        </p>
      </section>

      {/* Rewards */}
      <section aria-labelledby="my-rewards">
        <h3 id="my-rewards" className="text-lg font-bold">My rewards</h3>
        {data.rewards.length ? (
          <ul className="mt-3 grid gap-3 lg:grid-cols-2">
            {data.rewards.map((r) => {
              const Icon = rewardIcon(r.reward_type);
              return (
                <li key={r.id} className="flex flex-col rounded-2xl border border-line bg-white p-5">
                  <div className="flex items-start justify-between gap-3">
                    <span className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand-strong"><Icon className="size-5" /></span><span className="font-bold text-ink">{rewardName(r.reward_type)}</span></span>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${rewardStatus[r.status].tone}`}>{rewardStatus[r.status].label}</span>
                  </div>
                  <p className="mt-3 text-sm text-muted">{rewardEffect(r.reward_type, r.promotion_days)}</p>
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                    <div><dt className="text-muted">Earned</dt><dd className="font-semibold">{date(r.earned_at)}</dd></div>
                    {r.status === 'AVAILABLE' && <div><dt className="text-muted">Use by</dt><dd className="font-semibold">{r.expires_at ? date(r.expires_at) : 'No expiry'}</dd></div>}
                    {r.status === 'REDEEMED' && <div><dt className="text-muted">Active until</dt><dd className="font-semibold">{date(r.promotion_ends_at)}</dd></div>}
                    {r.redeemed_title && <div className="col-span-2"><dt className="text-muted">Used on</dt><dd className="font-semibold">{r.redeemed_slug ? <Link className="link" to={`/properties/${r.redeemed_slug}`}>{r.redeemed_title}</Link> : r.redeemed_title}</dd></div>}
                    {r.status === 'REVOKED' && r.revoked_reason && <div className="col-span-2"><dt className="text-muted">Reason</dt><dd>{r.revoked_reason}</dd></div>}
                  </dl>
                  {r.status === 'AVAILABLE' && (data.listings.length
                    ? <button type="button" className="btn btn-primary mt-4" onClick={() => { setRedeeming(r); setPropertyId(data.listings[0]!.id); }}>Use on a listing</button>
                    : <p className="mt-4 text-sm text-muted">You need a published listing to use this reward. <Link to="/list-property" className="link">Add a listing</Link></p>)}
                </li>
              );
            })}
          </ul>
        ) : <p className="mt-2 rounded-2xl border border-dashed border-line bg-white p-5 text-sm text-muted">No rewards yet. Your first reward unlocks at {data.milestones[0]?.referrals_required ?? 3} successful referrals.</p>}
        {available.length > 0 && <p className="mt-2 text-sm text-muted">Use rewards before they expire.</p>}
      </section>

      {/* How it works */}
      <section className="rounded-[22px] border border-line bg-white p-6" aria-labelledby="referral-rules">
        <h3 id="referral-rules" className="text-lg font-bold">When does a referral count?</h3>
        <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            'They create a new Vilha account using your link.',
            'They add a 10-digit mobile number that no other account uses.',
            'They submit a property listing.',
            'The Vilha team approves their listing and the referral.',
          ].map((text, index) => (
            <li key={text} className="flex gap-3 rounded-xl bg-canvas p-4 text-sm leading-relaxed text-ink"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink text-xs font-bold text-white">{index + 1}</span>{text}</li>
          ))}
        </ol>
        <p className="mt-3 text-sm text-muted">Your own accounts, duplicate accounts and existing members don’t count. Each reward is given once.</p>
      </section>

      {/* History */}
      <section aria-labelledby="referral-history">
        <h3 id="referral-history" className="text-lg font-bold">Referral history</h3>
        {data.history.length ? (
          <>
            <ul className="mt-3 space-y-2 md:hidden">
              {data.history.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-white p-4">
                  <span className="min-w-0"><span className="block truncate font-semibold text-ink">{h.name}</span><span className="text-xs text-muted">Joined {date(h.registeredAt)} · {h.counted ? 'Counted' : 'Not counted'}</span>{h.reason && <span className="mt-1 block text-xs text-danger">{h.reason}</span>}</span>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${statusInfo[h.status].tone}`}>{statusInfo[h.status].label}</span>
                </li>
              ))}
            </ul>
            <div className="table-scroll mt-3 hidden md:block">
              <table className="data-table">
                <thead><tr><th>Referred owner</th><th>Registration date</th><th>Status</th><th>Reward</th></tr></thead>
                <tbody>{data.history.map((h) => (
                  <tr key={h.id}><td className="font-semibold">{h.name}</td><td>{date(h.registeredAt)}</td><td><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${statusInfo[h.status].tone}`}>{statusInfo[h.status].label}</span>{h.reason && <small className="mt-1 block text-danger">{h.reason}</small>}</td><td>{h.counted ? 'Counted' : 'Not counted'}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="mt-3 rounded-2xl border border-line bg-white"><EmptyState icon={Users} title="No referrals yet">Share your link on WhatsApp with owners you know. They’ll appear here when they sign up.</EmptyState></div>
        )}
      </section>

      {redeeming && (
        <Modal title={`Use ${rewardName(redeeming.reward_type)}`} description={rewardEffect(redeeming.reward_type, redeeming.promotion_days)} onClose={() => { if (!busy) setRedeeming(null); }}
          footer={<><button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setRedeeming(null)}>Cancel</button><button type="button" className="btn btn-primary" disabled={busy || !propertyId} onClick={redeem}>{busy && <span className="spinner" />}Activate now</button></>}>
          <fieldset>
            <legend className="label">Choose a published listing</legend>
            <div className="mt-2 grid gap-2">
              {data.listings.map((l) => (
                <label key={l.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3.5 ${propertyId === l.id ? 'border-ink bg-canvas' : 'border-line'}`}>
                  <input type="radio" name="reward-listing" className="size-4" checked={propertyId === l.id} onChange={() => setPropertyId(l.id)} />
                  <span className="min-w-0"><span className="block truncate font-semibold text-ink">{l.title}</span><span className="text-xs text-muted">{l.locality}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
          <p className="mt-3 text-sm text-muted">This can’t be moved to another listing later. Using it on a listing that is already promoted extends the promotion.</p>
        </Modal>
      )}
    </div>
  );
}

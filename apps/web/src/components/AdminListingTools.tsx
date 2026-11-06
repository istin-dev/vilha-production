import { Eye, Flag, Heart, LockOpen, MessageCircle, Megaphone, Star } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../AuthContext';
import { api, errorMessage } from '../lib/api';
import { dateTime, money } from '../lib/format';
import { Modal, Notice } from './ui';

type Stats = { views: number; views30: number; enquiries: number; saves: number; unlocks: number; openReports: number;
  adminPromotions: { promotion_type: string; days: number; ends_at: string; reason: string; created_at: string; cancelled_at: string | null; created_by: string | null }[] };

const activeUntil = (until?: string | null) => (until && until > new Date().toISOString() ? until : null);

/** Views, enquiries, saves, unlocks and open reports for one listing. */
export function ListingStats({ listingId, refreshKey }: { listingId: string; refreshKey: number }) {
  const { token } = useAuth();
  const [stats, setStats] = useState<Stats | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => { try { const s = await api<Stats>(`/v1/manage/listings/${listingId}/stats`, {}, (await token()) ?? undefined); if (alive) setStats(s); } catch { /* stats are optional */ } })();
    return () => { alive = false; };
  }, [listingId, token, refreshKey]);
  if (!stats) return null;
  const items = [
    { icon: Eye, label: 'Views', value: stats.views, hint: `${stats.views30} in last 30 days` },
    { icon: MessageCircle, label: 'Enquiries', value: stats.enquiries },
    { icon: Heart, label: 'Saves', value: stats.saves },
    { icon: LockOpen, label: 'Unlocks', value: stats.unlocks },
  ];
  return (
    <section>
      <h3 className="text-sm font-bold uppercase tracking-wider text-muted">Listing statistics</h3>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {items.map(({ icon: Icon, label, value, hint }) => (
          <div key={label} className="rounded-xl border border-line p-3"><p className="flex items-center gap-1.5 text-xs font-semibold text-muted"><Icon className="size-3.5" />{label}</p><p className="mt-1 text-xl font-extrabold">{value}</p>{hint && <p className="text-xs text-subtle">{hint}</p>}</div>
        ))}
      </div>
      {stats.openReports > 0 && <Notice tone="warning" className="mt-3"><Flag className="inline size-4" /> {stats.openReports} open report{stats.openReports === 1 ? '' : 's'} from visitors. See <b>Reported listings</b>.</Notice>}
      <p className="mt-2 text-xs text-subtle">Views count visitors opening the property page (not the owner or admins).</p>
    </section>
  );
}

/** Feature or promote a published listing for a number of days, or end an admin-granted period early. */
export function ListingPromotion({ listingId, published, featuredUntil, promotedUntil, onChanged }: { listingId: string; published: boolean; featuredUntil?: string | null; promotedUntil?: string | null; onChanged: () => unknown }) {
  const { token } = useAuth();
  const [type, setType] = useState<'FEATURED' | 'PROMOTED'>('FEATURED'), [days, setDays] = useState('7'), [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false), [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const featured = activeUntil(featuredUntil), promoted = activeUntil(promotedUntil);
  const call = async (method: 'POST' | 'DELETE', kind: 'FEATURED' | 'PROMOTED') => {
    setBusy(true); setMessage(null);
    try {
      const t = (await token()) ?? undefined;
      if (method === 'POST') {
        const r = await api<{ endsAt: string }>(`/v1/manage/listings/${listingId}/promotion`, { method, body: JSON.stringify({ type: kind, days: Number(days), reason }) }, t);
        setMessage({ tone: 'success', text: `${kind === 'FEATURED' ? 'Featured' : 'Promoted'} until ${dateTime(r.endsAt)}.` }); setReason('');
      } else {
        const r = await api<{ remainingUntil: string | null }>(`/v1/manage/listings/${listingId}/promotion?type=${kind}`, { method }, t);
        setMessage({ tone: 'success', text: r.remainingUntil ? `Admin period ended. The owner's referral reward keeps it ${kind === 'FEATURED' ? 'featured' : 'promoted'} until ${dateTime(r.remainingUntil)}.` : 'Promotion ended.' });
      }
      await onChanged();
    } catch (e) { setMessage({ tone: 'error', text: errorMessage(e) }); } finally { setBusy(false); }
  };
  return (
    <section className="rounded-2xl border border-line p-4">
      <h3 className="flex items-center gap-2 font-bold"><Megaphone className="size-4 text-brand-strong" />Feature or promote</h3>
      <p className="mt-1 text-sm text-muted"><b>Featured</b>: first in search with a gold badge. <b>Promoted</b>: near the top with a “Promoted” badge. Use as a goodwill gesture or when an owner pays for a boost. Applies to “Newest first” sorting.</p>
      <div className="mt-3 flex flex-wrap gap-2 text-sm">
        {featured ? <span className="badge bg-[#f5b301] text-ink"><Star />Featured until {dateTime(featured)}</span> : null}
        {promoted ? <span className="badge badge-dark">Promoted until {dateTime(promoted)}</span> : null}
        {!featured && !promoted && <span className="text-muted">Not featured or promoted.</span>}
      </div>
      {message && <Notice tone={message.tone} className="mt-3" onDismiss={() => setMessage(null)}>{message.text}</Notice>}
      {published ? (
        <>
          <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_7rem]">
            <label><span className="label">Type</span><select className="field" value={type} onChange={(e) => setType(e.target.value as 'FEATURED' | 'PROMOTED')}><option value="FEATURED">Featured (first in search)</option><option value="PROMOTED">Promoted (near the top)</option></select></label>
            <label><span className="label">Days</span><input className="field" type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} /></label>
          </div>
          <label className="mt-3 block"><span className="label">Reason (optional)</span><input className="field" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Paid ₹199 boost, receipt 42" /></label>
          <p className="help">If it is already {type === 'FEATURED' ? 'featured' : 'promoted'}, the days are added to the end.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || !(Number(days) >= 1 && Number(days) <= 365)} onClick={() => void call('POST', type)}>{busy && <span className="spinner" />}{type === 'FEATURED' ? 'Feature' : 'Promote'} for {days || '?'} day{days === '1' ? '' : 's'}</button>
            {featured && <button type="button" className="btn btn-danger-outline btn-sm" disabled={busy} onClick={() => void call('DELETE', 'FEATURED')}>End featured</button>}
            {promoted && <button type="button" className="btn btn-danger-outline btn-sm" disabled={busy} onClick={() => void call('DELETE', 'PROMOTED')}>End promoted</button>}
          </div>
          <p className="help">Ending removes only days granted here; days from the owner's referral rewards stay.</p>
        </>
      ) : <p className="mt-2 text-sm text-muted">Only published listings can be featured or promoted.</p>}
    </section>
  );
}

type Editable = { id: string; title: string; description: string; price_minor: number; locality: string; private_address: string; property_type: string; purpose: string; bedrooms: number | null; bathrooms: number | null; area_sqft: number; deposit_minor: number | null };

/** Admin correction of the main listing details. Saved straight away and recorded in the audit log. */
export function ListingEditForm({ listing, onClose, onSaved }: { listing: Editable; onClose: () => void; onSaved: (fields: string[]) => unknown }) {
  const { token } = useAuth();
  const land = listing.property_type === 'Plot';
  const [form, setForm] = useState({
    title: listing.title, description: listing.description, price: String(listing.price_minor / 100), locality: listing.locality, address: listing.private_address,
    bedrooms: listing.bedrooms == null ? '' : String(listing.bedrooms), bathrooms: listing.bathrooms == null ? '' : String(listing.bathrooms), area: String(listing.area_sqft),
    deposit: listing.deposit_minor == null ? '' : String(listing.deposit_minor / 100),
  });
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    const body: Record<string, unknown> = { title: form.title, description: form.description, priceMinor: Math.round(Number(form.price) * 100), locality: form.locality, address: form.address };
    if (!land) Object.assign(body, { bedrooms: form.bedrooms === '' ? null : Number(form.bedrooms), bathrooms: form.bathrooms === '' ? null : Number(form.bathrooms), areaSqft: Number(form.area) });
    if (listing.purpose === 'RENT') body.depositMinor = form.deposit === '' ? null : Math.round(Number(form.deposit) * 100);
    try {
      const result = await api<{ updated: boolean; fields?: string[] }>(`/v1/manage/listings/${listing.id}/details`, { method: 'PATCH', body: JSON.stringify(body) }, (await token()) ?? undefined);
      await onSaved(result.fields ?? []);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Modal title="Edit listing details" description="Changes are saved straight away and recorded in the audit log. The owner can still edit their listing later." onClose={() => { if (!busy) onClose(); }}>
      <form className="grid gap-4" onSubmit={submit}>
        {error && <Notice tone="error">{error}</Notice>}
        <label><span className="label">Title</span><input className="field" required minLength={5} maxLength={120} value={form.title} onChange={set('title')} /></label>
        <label><span className="label">Description</span><textarea className="field min-h-40" required minLength={20} maxLength={5000} value={form.description} onChange={set('description')} /><span className="help">Remove phone numbers or links typed into the description. Contact details are shown only after an unlock.</span></label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label><span className="label">{listing.purpose === 'RENT' ? 'Monthly rent (₹)' : 'Price (₹)'}</span><input className="field" type="number" required min={1} step="1" value={form.price} onChange={set('price')} /><span className="help">{Number(form.price) > 0 ? money(Math.round(Number(form.price) * 100)) : ''}</span></label>
          <label><span className="label">Locality</span><input className="field" required minLength={2} maxLength={100} value={form.locality} onChange={set('locality')} /></label>
          {!land && <>
            <label><span className="label">Bedrooms</span><input className="field" type="number" min={0} max={20} value={form.bedrooms} onChange={set('bedrooms')} /></label>
            <label><span className="label">Bathrooms</span><input className="field" type="number" min={0} max={20} value={form.bathrooms} onChange={set('bathrooms')} /></label>
            <label><span className="label">Built-up area (sq.ft)</span><input className="field" type="number" required min={1} value={form.area} onChange={set('area')} /></label>
          </>}
          {listing.purpose === 'RENT' && <label><span className="label">Security deposit (₹)</span><input className="field" type="number" min={0} value={form.deposit} onChange={set('deposit')} /></label>}
        </div>
        <label><span className="label">Private address</span><textarea className="field" required minLength={5} maxLength={500} value={form.address} onChange={set('address')} /><span className="help">Never shown publicly.</span></label>
        {land && <p className="help">Land area and land details are edited by the owner.</p>}
        <div className="flex justify-end gap-2"><button type="button" className="btn btn-outline" disabled={busy} onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy && <span className="spinner" />}Save changes</button></div>
      </form>
    </Modal>
  );
}

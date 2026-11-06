import {EnquiryConversation} from '../components/EnquiryConversation';
import { ReferEarn } from '../components/ReferEarn';
import { UnlockedProperties } from '../components/UnlockedProperties';
import { ArrowRight, Building2, Eye, Gift, GitCompareArrows, Heart, Inbox, LayoutDashboard, Pencil, Plus, Search, Ticket, Trash2, UserRound } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { PropertyCard } from '../components/PropertyCard';
import { ConfirmDialog, EmptyState, ErrorState, Notice, PageLoader, StatusBadge } from '../components/ui';
import { Metric, Workspace } from '../components/Workspace';
import { api, errorMessage } from '../lib/api';
import { date, money, moneyShort, relativeDate } from '../lib/format';
import { useConfig, usePageMeta } from '../lib/hooks';
import { CreditBalance, dateTime } from '../components/CreditBalance';
import type { PlanPurchase, Property } from '../types';

type Listing = { id: string; slug: string; title: string; locality: string; state: string; rejection_reason: string | null; price_minor: number; updated_at: string; views?: number; enquiries?: number; saves?: number; featured_until?: string | null; promoted_until?: string | null };
type Enquiry = { id: string; title: string; slug: string; message: string; status: string; customer_name: string; owner_name: string; owner_uid: string; customer_uid: string; created_at: string };
type Data = { saved: Property[]; enquiries: Enquiry[]; listings: Listing[] };
const emptyData: Data = { saved: [], enquiries: [], listings: [] };

const listingFilters = [
  { value: 'ALL', label: 'All' },
  { value: 'DRAFT', label: 'Drafts' },
  { value: 'PENDING_REVIEW', label: 'In review' },
  { value: 'APPROVED', label: 'Published' },
  { value: 'REJECTED', label: 'Needs changes' },
  { value: 'ARCHIVED', label: 'Archived' },
];

export function Dashboard() {
  const { user, profile, token, refresh, access } = useAuth();
  const { freeProperties } = useConfig();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'overview';
  const isOwner = profile?.role === 'OWNER' || profile?.role === 'ADMIN';
  const [data, setData] = useState<Data>(emptyData);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busyId, setBusyId] = useState('');
  const [archive, setArchive] = useState<Listing | null>(null);
  const [conversation,setConversation]=useState<Enquiry|null>(null);
  const [deleteEnquiry,setDeleteEnquiry]=useState<Enquiry|null>(null);
  const [listingFilter, setListingFilter] = useState('ALL');
  const [enquiryView, setEnquiryView] = useState<'received' | 'sent'>(isOwner ? 'received' : 'sent');
  usePageMeta('Dashboard', undefined, { noindex: true });

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const t = await token();
      const [saved, enquiries, listings] = await Promise.all([
        api<Property[]>('/v1/favourites', {}, t),
        api<Enquiry[]>('/v1/workspace/enquiries', {}, t),
        isOwner ? api<Listing[]>('/v1/owner/properties', {}, t) : Promise.resolve([]),
      ]);
      setData({ saved, enquiries, listings });
    } catch (error) {
      setLoadError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [token, isOwner]);

  useEffect(() => { void load(); }, [load]);

  const select = (value: string) => {
    setNotice(null);
    setParams(value === 'overview' ? {} : { tab: value });
  };

  const run = async (id: string, action: () => Promise<unknown>, success: string) => {
    setBusyId(id);
    setNotice(null);
    try {
      await action();
      setNotice({ tone: 'success', text: success });
      await load();
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
    } finally {
      setBusyId('');
    }
  };

  if (!user || !profile) return <PageLoader />;

  const received = data.enquiries.filter((e) => e.owner_uid === user.uid);
  const sent = data.enquiries.filter((e) => e.customer_uid === user.uid);
  const newEnquiries = received.filter((e) => e.status === 'OPEN').length;
  const firstName = (profile.name || 'there').split(' ')[0];

  const items = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    ...(isOwner ? [{ id: 'listings', label: 'My listings', icon: Building2, count: data.listings.filter((l) => l.state === 'REJECTED').length }] : []),
    { id: 'refer', label: 'Refer & Earn', icon: Gift },
    { id: 'enquiries', label: 'Enquiries', icon: Inbox, count: newEnquiries },
    { id: 'saved', label: 'Saved', icon: Heart, count: data.saved.length },
    { id: 'unlocked', label: 'Unlocked properties', icon: Eye },
    { id: 'access', label: 'My plan', icon: Ticket },
    { id: 'profile', label: 'Profile', icon: UserRound },
  ];

  const headings: Record<string, [string, string]> = {
    overview: [`Hello, ${firstName}`, 'Here is what is happening with your Vilha account.'],
    listings: ['My listings', 'Create, edit and track the review status of your properties.'],
    enquiries: ['Enquiries', 'Messages from interested buyers and tenants, and enquiries you have sent.'],
    saved: ['Saved properties', 'Your shortlist of properties to compare and revisit.'],
    unlocked: ['Unlocked properties', 'Revisit properties you have unlocked, including their photos and owner contact details.'],
    access: ['My plan', 'Your current plan, its dates and your purchase history.'],
    profile: ['Profile', 'Your name and the phone number buyers use to reach you.'],
    refer: ['Refer & Earn', 'Invite other property owners to Vilha and earn free listing promotions.'],
  };
  const [title, subtitle] = headings[tab] ?? headings.overview!;

  const listingRows = (rows: Listing[]) => (
    <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
      {rows.map((listing) => (
        <li key={listing.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-5 sm:p-5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge value={listing.state} />
              <span className="text-xs text-subtle">Updated {relativeDate(listing.updated_at)}</span>
            </div>
            <p className="mt-2 truncate font-bold text-ink">{listing.title}</p>
            <p className="text-sm text-muted">{listing.locality} · {money(listing.price_minor)}</p>
            {listing.state === 'APPROVED' && <p className="mt-1 text-xs font-semibold text-muted">{listing.views ?? 0} view{listing.views === 1 ? '' : 's'} · {listing.enquiries ?? 0} enquir{listing.enquiries === 1 ? 'y' : 'ies'} · {listing.saves ?? 0} save{listing.saves === 1 ? '' : 's'}{listing.featured_until && listing.featured_until > new Date().toISOString() ? ' · Featured' : listing.promoted_until && listing.promoted_until > new Date().toISOString() ? ' · Promoted' : ''}</p>}
            {listing.state === 'REJECTED' && listing.rejection_reason && (
              <p className="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-[#7a1a12]"><strong>Reviewer note:</strong> {listing.rejection_reason}</p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {listing.state === 'APPROVED' && <Link to={`/properties/${listing.slug}`} className="btn btn-ghost btn-sm"><Eye />View</Link>}
            {listing.state !== 'ARCHIVED' && (
              <Link to={`/list-property?edit=${listing.id}`} className="btn btn-outline btn-sm"><Pencil />{listing.state === 'DRAFT' || listing.state === 'REJECTED' ? 'Continue' : 'Edit'}</Link>
            )}
            {listing.state !== 'ARCHIVED' && (
              <button type="button" className="btn btn-danger-outline btn-sm" disabled={busyId === listing.id} onClick={() => setArchive(listing)}><Trash2 />Archive</button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );

  const enquiryList = (rows: Enquiry[], incoming: boolean) => rows.length ? (
    <ul className="space-y-3">
      {rows.map((enquiry) => (
        <li key={enquiry.id} className="rounded-2xl border border-line bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <Link to={`/properties/${enquiry.slug}`} className="font-bold text-ink hover:text-brand-strong">{enquiry.title}</Link>
              <p className="text-sm text-muted">{incoming ? `From ${enquiry.customer_name}` : `To ${enquiry.owner_name}`} · {date(enquiry.created_at)}</p>
            </div>
            {incoming ? (
              <label>
                <span className="sr-only">Enquiry status</span>
                <select className="field !min-h-9 !py-1 !text-sm" value={enquiry.status} disabled={busyId === enquiry.id}
                  onChange={(e) => run(enquiry.id, async () => api(`/v1/workspace/enquiries/${enquiry.id}`, { method: 'PATCH', body: JSON.stringify({ status: e.target.value }) }, await token()), 'Enquiry status updated.')}>
                  <option value="OPEN">New</option>
                  <option value="REPLIED">Contacted</option>
                  <option value="CLOSED">Closed</option>
                </select>
              </label>
            ) : <StatusBadge value={enquiry.status} />}
          </div>
          <p className="mt-3 whitespace-pre-line rounded-xl bg-canvas p-4 text-[15px] leading-relaxed text-text">{enquiry.message}</p>
          <div className="mt-3 flex flex-wrap gap-2"><button type="button" className="btn btn-outline btn-sm" onClick={()=>setConversation(enquiry)}>View conversation / Reply</button><button type="button" className="btn btn-danger-outline btn-sm" onClick={()=>setDeleteEnquiry(enquiry)}><Trash2/>Delete</button></div>
        </li>
      ))}
    </ul>
  ) : (
    <div className="rounded-2xl border border-line bg-white">
      <EmptyState icon={Inbox} title={incoming ? 'No enquiries yet' : 'You haven’t sent any enquiries'} action={!incoming && <Link to="/properties" className="btn btn-primary">Browse properties</Link>}>
        {incoming ? 'When someone enquires about your property, it will appear here.' : 'Open a property you can view in full and send the owner a message.'}
      </EmptyState>
    </div>
  );

  return (
    <>
    {conversation&&<EnquiryConversation key={conversation.id} enquiry={conversation} onClose={()=>setConversation(null)} onChanged={load}/>}
    {deleteEnquiry&&<ConfirmDialog title="Delete this conversation for you?" description="It will be removed from your Enquiries. The other person keeps their copy. If they send a new reply, the conversation will come back." confirmLabel="Delete for me" onClose={()=>setDeleteEnquiry(null)} onConfirm={async()=>{await api(`/v1/workspace/enquiries/${encodeURIComponent(deleteEnquiry.id)}`,{method:'DELETE'},await token());await load();}}/>}
    <Workspace
      eyebrow="Your account"
      title={title}
      subtitle={subtitle}
      items={items}
      active={tab}
      onSelect={select}
      actions={!profile.listingRestricted && <Link to="/list-property" className="btn btn-accent"><Plus />{isOwner ? 'New listing' : 'List a property'}</Link>}
    >
      {profile.listingRestricted && <Notice tone="warning" className="mb-5">Listing properties has been turned off for your account by the Vilha team. You can still browse and contact owners. <Link to="/contact" className="link">Contact support</Link></Notice>}
      {notice && <Notice tone={notice.tone} className="mb-5" onDismiss={() => setNotice(null)}>{notice.text}</Notice>}
      {loading ? <PageLoader label="Loading your dashboard…" /> : loadError ? (
        <div className="rounded-3xl border border-line bg-white"><ErrorState message={loadError} onRetry={() => { setLoading(true); void load(); }} /></div>
      ) : (
        <>
          {tab === 'overview' && (
            <div className="space-y-6">
              <CreditBalance/>
              {(
                <Link to="/dashboard?tab=refer" className="group flex items-center gap-4 rounded-2xl bg-ink p-5 text-white transition hover:bg-[#1f1850]">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/10 text-[#7ee0d2]"><Gift className="size-5" aria-hidden="true" /></span>
                  <span className="min-w-0 flex-1"><span className="block font-bold text-white">Refer owners, earn free promotions</span><span className="block text-sm text-white/70">Invite owners you know and get your listings promoted for free.</span></span>
                  <ArrowRight className="size-5 shrink-0 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                </Link>
              )}
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {isOwner ? (
                  <>
                    <Metric label="Published" value={data.listings.filter((l) => l.state === 'APPROVED').length} hint={`${data.listings.filter((l) => l.state === 'PENDING_REVIEW').length} in review`} icon={Building2} />
                    <Metric label="New enquiries" value={newEnquiries} hint={`${received.length} received in total`} icon={Inbox} />
                  </>
                ) : (
                  <>
                    <Metric label="Enquiries sent" value={sent.length} icon={Inbox} />
                    <Metric label="Unlocked properties" value={access?.unlockedProperties??'--'} icon={Eye} />
                  </>
                )}
                <Metric label="Saved" value={data.saved.length} hint="On your shortlist" icon={Heart} />
                <Metric label="Available credits" value={access?.availableCredits??'--'} hint="Each property unlock is separate" icon={Ticket} />
              </div>

              {isOwner && data.listings.some((l) => l.state === 'REJECTED') && (
                <Notice tone="warning">Some of your listings need changes before they can be published. <button type="button" className="link" onClick={() => select('listings')}>Review them</button></Notice>
              )}

              <div className="grid gap-6 xl:grid-cols-2">
                <section className="panel">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-bold">{isOwner ? 'Recent listings' : 'Saved properties'}</h2>
                    <button type="button" className="link text-sm" onClick={() => select(isOwner ? 'listings' : 'saved')}>View all</button>
                  </div>
                  <div className="mt-4">
                    {isOwner ? (data.listings.length ? listingRows(data.listings.slice(0, 3)) : (
                      <EmptyState icon={Building2} title="List your first property" action={<Link to="/list-property" className="btn btn-primary"><Plus />Create listing</Link>}>It only takes a few minutes.</EmptyState>
                    )) : data.saved.length ? (
                      <ul className="space-y-2">{data.saved.slice(0, 4).map((p) => (
                        <li key={p.id}><Link to={`/properties/${p.slug}`} className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 hover:bg-canvas"><span className="min-w-0"><span className="block truncate font-semibold">{p.title}</span><span className="text-sm text-muted">{p.locality}</span></span><span className="font-bold">{moneyShort(p.priceMinor)}</span></Link></li>
                      ))}</ul>
                    ) : <EmptyState icon={Heart} title="Nothing saved yet" action={<Link to="/properties" className="btn btn-primary"><Search />Browse properties</Link>}>Tap the heart on any property to save it here.</EmptyState>}
                  </div>
                </section>
                <section className="panel">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-bold">Latest enquiries</h2>
                    <button type="button" className="link text-sm" onClick={() => select('enquiries')}>View all</button>
                  </div>
                  <div className="mt-4">
                    {data.enquiries.length ? (
                      <ul className="space-y-2">{data.enquiries.slice(0, 4).map((e) => (
                        <li key={e.id} className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 hover:bg-canvas">
                          <span className="min-w-0"><span className="block truncate font-semibold">{e.title}</span><span className="text-sm text-muted">{e.owner_uid === user.uid ? `From ${e.customer_name}` : `To ${e.owner_name}`} · {relativeDate(e.created_at)}</span></span>
                          <StatusBadge value={e.status} />
                        </li>
                      ))}</ul>
                    ) : <EmptyState icon={Inbox} title="No enquiries yet">Conversations about properties will appear here.</EmptyState>}
                  </div>
                </section>
              </div>

              {true && (
                <section className="flex flex-col gap-4 rounded-[22px] bg-ink p-6 text-white sm:flex-row sm:items-center sm:justify-between sm:p-7">
                  <div>
                    <h2 className="text-lg font-bold !text-white">Need to contact more owners?</h2>
                    <p className="mt-1 text-white/70">A plan opens every property’s full details for a fixed period.</p>
                  </div>
                  <Link to="/plans" className="btn btn-accent shrink-0">See plans<ArrowRight /></Link>
                </section>
              )}
            </div>
          )}

          {tab === 'listings' && isOwner && (
            <div>
              <div className="scrollbar-none -mx-4 mb-5 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="group" aria-label="Filter listings">
                {listingFilters.map((filter) => {
                  const count = filter.value === 'ALL' ? data.listings.length : data.listings.filter((l) => l.state === filter.value).length;
                  return (
                    <button key={filter.value} type="button" aria-pressed={listingFilter === filter.value} onClick={() => setListingFilter(filter.value)}
                      className="shrink-0 rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-muted aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white">
                      {filter.label} <span className="opacity-70">{count}</span>
                    </button>
                  );
                })}
              </div>
              {(() => {
                const rows = data.listings.filter((l) => listingFilter === 'ALL' || l.state === listingFilter);
                return rows.length ? listingRows(rows) : (
                  <div className="rounded-2xl border border-line bg-white">
                    <EmptyState icon={Building2} title={data.listings.length ? 'No listings in this status' : 'You have no listings yet'} action={<Link to="/list-property" className="btn btn-primary"><Plus />Create listing</Link>}>
                      Listings are reviewed by the Vilha team before they go live.
                    </EmptyState>
                  </div>
                );
              })()}
            </div>
          )}

          {tab === 'enquiries' && (
            <div>
              {isOwner && (
                <div className="mb-5 inline-flex rounded-xl bg-white p-1 ring-1 ring-line" role="group" aria-label="Enquiry direction">
                  {(['received', 'sent'] as const).map((view) => (
                    <button key={view} type="button" aria-pressed={enquiryView === view} onClick={() => setEnquiryView(view)} className="rounded-lg px-4 py-2 text-sm font-semibold capitalize text-muted aria-pressed:bg-ink aria-pressed:text-white">
                      {view} ({view === 'received' ? received.length : sent.length})
                    </button>
                  ))}
                </div>
              )}
              {enquiryList(isOwner && enquiryView === 'received' ? received : sent, isOwner && enquiryView === 'received')}
            </div>
          )}

          {tab === 'saved' && (data.saved.length ? (
            <>
              <p className="mb-4 flex items-center gap-2 text-sm text-muted"><GitCompareArrows className="size-4 shrink-0" />Tap <strong className="text-ink">Add to compare</strong> on up to 4 saved properties to see them side by side. Tap the red heart to remove one.</p>
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {data.saved.map((property) => (
                  <PropertyCard key={property.id} property={property}
                    onUnsave={() => setData((current) => ({ ...current, saved: current.saved.filter((p) => p.id !== property.id) }))} />
                ))}
              </div>
            </>
          ) : (
            <div className="rounded-2xl border border-line bg-white">
              <EmptyState icon={Heart} title="Your shortlist is empty" action={<Link to="/properties" className="btn btn-primary"><Search />Browse properties</Link>}>Save properties while you browse to compare them here.</EmptyState>
            </div>
          ))}

          {tab === 'refer' && <ReferEarn />}
          {tab === 'unlocked' && <UnlockedProperties />}
          {tab === 'access' && <MyPlan />}

          {tab === 'profile' && <ProfileForm onSaved={async (text) => { await refresh(); setNotice({ tone: 'success', text }); }} />}
        </>
      )}

      {archive && (
        <ConfirmDialog
          title="Archive this listing?"
          description={`“${archive.title}” will be removed from public search. The record is kept and an admin can restore it later. Archiving frees one of your listing slots.`}
          confirmLabel="Archive listing"
          onClose={() => setArchive(null)}
          onConfirm={() => run(archive.id, async () => api(`/v1/owner/properties/${archive.id}/archive`, { method: 'POST' }, await token()), 'Listing archived.')}
        />
      )}
    </Workspace>
    </>
  );
}

/** Detailed view of the member's current plan and every plan they have bought. */
function MyPlan() {
  const { access, accessLoading, refreshAccess, token } = useAuth();
  const { freeProperties } = useConfig();
  const [purchases, setPurchases] = useState<PlanPurchase[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive=true;
    void refreshAccess();
    const load=async()=>{
      if(document.visibilityState==='hidden')return;
      try{
        const rows=await api<PlanPurchase[]>('/v1/me/subscriptions',{cache:'no-store',signal:AbortSignal.timeout(10000)},await token());
        if(alive){setPurchases(Array.isArray(rows)?rows:[]);setError('');}
      }catch(err){if(alive)setError(errorMessage(err));}
    };
    void load();const timer=window.setInterval(()=>void load(),30000);
    const focus=()=>void load();window.addEventListener('focus',focus);
    return()=>{alive=false;clearInterval(timer);window.removeEventListener('focus',focus);};
    // Balance refreshes do not need to restart the purchase-history timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (accessLoading && !access) return <div className="space-y-6" aria-busy="true"><div className="skeleton h-64 rounded-[18px]" /><div className="skeleton h-40 rounded-[18px]" /></div>;

  return (
    <div className="space-y-6">
      <CreditBalance/>
        <section className="panel">
          <p className="eyebrow">Your credit packs</p>
          <h2 className="mt-2 text-2xl font-extrabold">{access?access.packages?.length?access.packages.map(pack=>pack.name).join(' + '):'No active paid credit pack':accessLoading?'Loading your packs...':'Pack information unavailable'}</h2>
          <p className="mt-2 text-muted">View your available credits, active packs and purchase history here.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/plans" className="btn btn-primary">Get property credits<ArrowRight /></Link>
            <Link to="/properties?free=true" className="btn btn-outline"><Gift />Free-to-view properties</Link>
          </div>
        </section>


      <section className="panel">
        <h2 className="text-lg font-bold">Purchase history</h2>
        {error ? <Notice tone="error" className="mt-4">{error}</Notice> : !purchases ? <p className="mt-4 text-sm text-muted">Loading…</p> : purchases.length ? (
          <div className="table-scroll mt-4">
            <table className="data-table">
              <thead><tr><th>Plan</th><th>Amount</th><th>Paid on</th><th>Valid</th><th>Status</th><th>Payment ID</th></tr></thead>
              <tbody>
                {purchases.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.planName}</strong><small>{p.audience === 'OWNER' && p.listingAllowance ? `${p.listingAllowance.used} of ${p.listingAllowance.total} listings used` : p.creditLimit?`${p.creditLimit} property credits - ${p.durationDays*24} hours`:`${p.durationDays} days legacy access`}</small></td>
                    <td>{p.amountMinor ? money(p.amountMinor) : '—'}</td>
                    <td>{date(p.paidAt)}</td>
                    <td className="whitespace-nowrap">{date(p.startsAt)} – {date(p.expiresAt)}</td>
                    <td><StatusBadge value={p.status} /></td>
                    <td className="font-mono text-xs">{p.paymentId || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="mt-3 text-sm text-muted">You have not bought a plan yet.</p>}
        <p className="mt-4 text-xs text-muted">For help with an existing payment, see our <Link to="/refund" className="link">refund & cancellation policy</Link> or <Link to="/contact" className="link">contact support</Link>.</p>
      </section>
    </div>
  );
}

function CheckIcon() {
  return <svg viewBox="0 0 24 24" className="mt-0.5 size-4 shrink-0 text-brand-strong" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>;
}

function ProfileForm({ onSaved }: { onSaved: (message: string) => Promise<void> }) {
  const { profile, user, token } = useAuth();
  const [name, setName] = useState(profile?.name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (phone && !/^[6-9]\d{9}$/.test(phone)) return setError('Enter a valid 10-digit Indian mobile number.');
    setBusy(true);
    try {
      await api('/v1/me/profile', { method: 'PATCH', body: JSON.stringify({ name, ...(phone ? { phone } : {}) }) }, await token());
      await onSaved('Profile saved.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={save} className="panel max-w-2xl">
      {error && <Notice tone="error" className="mb-5">{error}</Notice>}
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="sm:col-span-2">
          <span className="label">Full name</span>
          <input className="field" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </label>
        <label>
          <span className="label">Email</span>
          <input className="field" value={profile?.email || user?.email || ''} readOnly />
          <span className="help">Managed by your sign-in provider.</span>
        </label>
        <label>
          <span className="label">Mobile / WhatsApp</span>
          <span className="flex">
            <span className="grid place-items-center rounded-l-xl border border-r-0 border-[#d5d8e3] bg-canvas px-3 text-sm font-semibold text-muted">+91</span>
            <input className="field !rounded-l-none" inputMode="numeric" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} placeholder="10-digit number" autoComplete="tel-national" />
          </span>
          <span className="help">Shown to people who can view your listings in full.</span>
        </label>
      </div>
      <button className="btn btn-primary mt-6" disabled={busy}>{busy && <span className="spinner" />}Save profile</button>
    </form>
  );
}

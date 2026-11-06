import {PaymentMethodsCheck} from '../components/PaymentMethodsCheck';
import { AdminUnlocks } from '../components/AdminUnlocks';
import { AdminReferrals } from '../components/AdminReferrals';
import { AdminStorage } from '../components/AdminStorage';
import { AdminReports } from '../components/AdminReports';
import { AdminRevenue } from '../components/AdminRevenue';
import { AdminMember } from '../components/AdminMember';
import { ListingEditForm, ListingPromotion, ListingStats } from '../components/AdminListingTools';
import { usePaged } from '../lib/paged';
import { landRows, landFromRow } from '../lib/land';
import { Activity, ArrowRight, Building2, CreditCard, Download, Flag, Gift, Inbox, LayoutDashboard, ListChecks, LockKeyhole, Mail, Megaphone, MessageCircle, Pencil, Plus, RefreshCw, Search, Settings2, Star, Ticket, Trash2, Users } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { DataTable } from '../components/DataTable';
import { PrivateImage } from '../components/PrivateImage';
import { ConfirmDialog, EmptyState, ErrorState, Modal, Notice, PageLoader, Pagination, StatusBadge } from '../components/ui';
import { Metric, Workspace } from '../components/Workspace';
import { api, downloadFile, errorMessage } from '../lib/api';
import { AMENITIES, area, availableLabel, date, dateTime, depositLabel, distanceLabel, facingLabel, floorLabel, money, NEARBY_PLACES, NOT_SPECIFIED, openSidesCountLabel, openSidesLabel, parkingLabel, petsLabel, propertyAgeLabel, relativeDate, tenantLabel, typeLabel } from '../lib/format';
import { photoCategoryLabel } from '../lib/photoCategories';
import { useDebounced, usePageMeta } from '../lib/hooks';

type Listing = { revision: number; id: string; slug: string; title: string; locality: string; state: string; purpose: string; property_type: string; price_minor: number; area_sqft: number; owner_name: string; owner_email: string; photo_count: number; free_preview?: number; credit_cost?:number; open_reports?: number; featured_until?: string | null; promoted_until?: string | null; updated_at: string; created_at: string };
type ListingDetail = Listing & { description: string; private_address: string; private_latitude?:number|null; private_longitude?:number|null; owner_phone: string | null; bedrooms: number | null; bathrooms: number | null; furnishing: string | null; facing: string | null; open_sides: string[] | null; rejection_reason: string | null;
  property_age: string | null; floor_number: number | null; parking: string | null; amenities: string[] | null; available_from: string | null; deposit_minor: number | null;
  tenant_preference: string | null; pets_allowed: number | null; nearby: Record<string, number> | null; images: { id: string; status: string; width?: number | null; height?: number | null; category?: string; free_visible?: number | null }[] };
type Member = { firebase_uid: string; email: string; display_name: string; phone: string | null; role: string; status: string; listing_restricted?: number; is_main_admin?: number; available_credits?:number; deletion_pending?:number; approved_listing_count?:number; listing_count: number; created_at: string };
type Plan = { id: string; name: string; description: string; price_minor: number; duration_days: number; active: number; access_mode: string; listing_allowance?: number | null; credit_limit?: number | null; purchases?: number };
type NewPlan = { audience: 'CUSTOMER' | 'OWNER' };
type Payment = { user_uid?: string; provider?:'CASHFREE'|'RAZORPAY';provider_order_id?:string;provider_payment_id?:string|null;refunded_minor?:number;id: string; email: string; plan_name: string; amount_minor: number; status: string; razorpay_order_id: string; razorpay_payment_id: string | null; created_at: string };
type Subscription = { id: string; email: string; plan_name: string; status: string; starts_at: string; expires_at: string };
type ActivityRow = { id: string; action: string; target_type: string; target_id: string; actor_email: string | null; created_at: string };
type Message = { retention_hold?:number; id: string; name: string; email: string; phone: string | null; topic: string; message: string; status: string; created_at: string };
type Settings = Record<string, string | number | boolean>;

type Stats = { pending: number; live: number; members: number; owners: number; newMembers: number; revenue: number; paid: number; activeSubs: number; newMessages: number; openReports: number };
type Data = { plans: Plan[]; messages: Message[]; settings: Settings; stats: Stats };
const PAGE = 25;
const isActive = (until?: string | null) => Boolean(until && until > new Date().toISOString());

const sections = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'listings', label: 'Listings', icon: Building2 },
  { id: 'reports', label: 'Reported listings', icon: Flag },
  { id: 'users', label: 'People', icon: Users },
  { id: 'unlocks', label: 'Property unlocks', icon: LockKeyhole },
  { id: 'referrals', label: 'Referral Management', icon: Gift },
  { id: 'messages', label: 'Messages', icon: Mail },
  { id: 'plans', label: 'Plans', icon: Ticket },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'subscriptions', label: 'Subscriptions', icon: ListChecks },
  { id: 'activity', label: 'Audit log', icon: Activity },
  { id: 'settings', label: 'Settings', icon: Settings2 },
];

const listingTabs = [
  { value: 'PENDING_REVIEW', label: 'Review queue' },
  { value: 'APPROVED', label: 'Published' },
  { value: 'REJECTED', label: 'Returned' },
  { value: 'DRAFT', label: 'Drafts' },
  { value: 'ARCHIVED', label: 'Archived' },
  { value: '', label: 'All' },
];

export function Admin() {
  const { token, profile } = useAuth();
  const [tab, setTab] = useState('overview');
  const [reloads, setReloads] = useState(0);
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [listingTab, setListingTab] = useState('PENDING_REVIEW');
  const [listingQuery, setListingQuery] = useState('');
  const [listingPage, setListingPage] = useState(1);
  const [people, setPeople] = useState({ query: '', status: '', page: 1 });
  const [pay, setPay] = useState({ query: '', status: '', page: 1, from: '', to: '' });
  const [subs, setSubs] = useState({ query: '', page: 1 });
  const [audit, setAudit] = useState({ query: '', page: 1 });
  const [memberUid, setMemberUid] = useState<string | null>(null);
  const [editingListing, setEditingListing] = useState(false);
  const [detailReload, setDetailReload] = useState(0);
  const [detail, setDetail] = useState<ListingDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState('');
  const [returnReason, setReturnReason] = useState<string | null>(null);
  const [creditMember,setCreditMember]=useState<Member|null>(null);
  const [planEdit, setPlanEdit] = useState<Plan | NewPlan | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; description: string; label: string; action: () => Promise<unknown> } | null>(null);
  const [busy, setBusy] = useState(false);
  usePageMeta('Admin console', undefined, { noindex: true });

  const load = useCallback(async () => {
    setRefreshing(true);
    setLoadError('');
    try {
      const t = await token();
      const get = <T,>(path: string) => api<T>(path, {}, t);
      // Long lists (listings, people, payments, …) load page by page in their own tabs.
      const [plans, messages, settings, stats] = await Promise.all([
        get<Plan[]>('/v1/manage/plans'), get<Message[]>('/v1/manage/messages'), get<Settings>('/v1/manage/settings'), get<Stats>('/v1/manage/stats'),
      ]);
      setData({ plans, messages, settings, stats });
    } catch (error) {
      setLoadError(errorMessage(error));
    } finally {
      setRefreshing(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const listingSearch = useDebounced(listingQuery, 300), peopleSearch = useDebounced(people.query, 300), paySearch = useDebounced(pay.query, 300), subsSearch = useDebounced(subs.query, 300), auditSearch = useDebounced(audit.query, 300);
  const listingsPage = usePaged<Listing>('/v1/manage/listings', { state: listingTab, search: listingSearch, page: listingPage, limit: PAGE }, token, reloads, tab === 'listings');
  const queuePreview = usePaged<Listing>('/v1/manage/listings', { state: 'PENDING_REVIEW', limit: 4 }, token, reloads, tab === 'overview');
  const recentActivity = usePaged<ActivityRow>('/v1/manage/activity', { limit: 6 }, token, reloads, tab === 'overview');
  const peoplePage = usePaged<Member>('/v1/manage/users', { search: peopleSearch, status: people.status, page: people.page, limit: PAGE }, token, reloads, tab === 'users');
  const paymentsPage = usePaged<Payment>('/v1/manage/payments', { search: paySearch, status: pay.status, page: pay.page, limit: PAGE }, token, reloads, tab === 'payments');
  const subsPage = usePaged<Subscription>('/v1/manage/subscriptions', { search: subsSearch, page: subs.page, limit: PAGE }, token, reloads, tab === 'subscriptions');
  const auditPage = usePaged<ActivityRow>('/v1/manage/activity', { search: auditSearch, page: audit.page, limit: PAGE }, token, reloads, tab === 'activity');

  const download = async (path: string, name: string) => {
    setBusy(true); setNotice(null);
    try { await downloadFile(path, (await token()) ?? undefined, name); setNotice({ tone: 'success', text: 'Download started. The file contains personal data: store it securely and delete it when no longer needed.' }); }
    catch (error) { setNotice({ tone: 'error', text: errorMessage(error) }); } finally { setBusy(false); }
  };
  const openMember = (uid: string) => setMemberUid(uid);

  const perform = async (path: string, method: string, body: unknown, success: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await api(path, { method, body: JSON.stringify(body) }, await token());
      setNotice({ tone: 'success', text: success });
      await load();
      setReloads((n) => n + 1);
      return true;
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const openListing = async (id: string) => {
    setMemberUid(null);
    setDetailLoading(id);
    try {
      setDetail(await api<ListingDetail>(`/v1/workspace/listings/${id}`, {}, await token()));
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
    } finally {
      setDetailLoading('');
    }
  };

  const reconcilePayments=async()=>{
    setBusy(true);setNotice(null);
    try{
      const result=await api<{checked:number;failed:number}>('/v1/manage/payments/reconcile',{method:'POST'},await token());
      await load();setNotice({tone:result.failed?'error':'success',text:result.failed?`${result.checked} payment records checked. ${result.failed} could not be verified; try again shortly or check the Cashfree configuration.`:'Cashfree payment and refund statuses checked. Verified changes have been saved.'});
    }catch(error){setNotice({tone:'error',text:errorMessage(error)});}finally{setBusy(false);}
  };

  const listingAction = async (action: 'publish' | 'return' | 'archive' | 'restore', reason = '') => {
    if (!detail) return;
    const ok = action === 'publish'
      ? await perform(`/v1/admin/properties/${detail.id}/review`, 'POST', { decision: 'APPROVE', revision: detail.revision }, `“${detail.title}” is now published.`)
      : await perform(`/v1/manage/listings/${detail.id}`, 'PATCH', { action, reason }, action === 'return' ? 'Listing returned to the owner with your note.' : action === 'archive' ? 'Listing archived.' : 'Listing restored to the review queue.');
    if (ok) {
      setDetail(null);
      setReturnReason(null);
    }
  };

  const select = (value: string) => {
    setTab(value);
    setNotice(null);
    window.scrollTo({ top: 0 });
  };

  const counts = data?.stats ?? { pending: 0, live: 0, members: 0, owners: 0, newMembers: 0, revenue: 0, paid: 0, activeSubs: 0, newMessages: 0, openReports: 0 };

  const items = sections.map((s) => ({ ...s, count: s.id === 'listings' ? counts.pending : s.id === 'messages' ? counts.newMessages : s.id === 'reports' ? counts.openReports : undefined }));
  const current = sections.find((s) => s.id === tab)!;


  const listingList = (rows: Listing[]) => (
    <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
      {rows.map((l) => (
        <li key={l.id}>
          <button type="button" className="flex w-full flex-col gap-2 p-4 text-left hover:bg-canvas sm:flex-row sm:items-center sm:gap-5 sm:p-5" onClick={() => openListing(l.id)} disabled={Boolean(detailLoading)}>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2"><StatusBadge value={l.state} />{l.state === 'APPROVED' && Boolean(l.free_preview) && <span className="badge badge-success"><Gift />Free to view</span>}{isActive(l.featured_until) && <span className="badge bg-[#f5b301] text-ink"><Star />Featured</span>}{!isActive(l.featured_until) && isActive(l.promoted_until) && <span className="badge badge-dark">Promoted</span>}{Boolean(l.open_reports) && <span className="badge badge-danger"><Flag />{l.open_reports} report{l.open_reports === 1 ? '' : 's'}</span>}<span className="text-xs text-subtle">{relativeDate(l.updated_at)}</span></span>
              <span className="mt-1.5 block truncate font-bold text-ink">{l.title}</span>
              <span className="block text-sm text-muted">{typeLabel(l.property_type)} · {l.locality} · {money(l.price_minor)} · {l.photo_count} photos</span>
              <span className="block text-sm text-muted">{l.owner_name} · {l.owner_email}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-brand-strong">{detailLoading === l.id ? <span className="spinner" /> : null}Review<ArrowRight className="size-4" /></span>
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <Workspace
      eyebrow="Admin console"
      title={current.label === 'Overview' ? 'Marketplace overview' : current.label}
      subtitle={tab === 'overview' ? `Signed in as ${profile?.email}. Every admin action is recorded in the audit log.` : undefined}
      items={items}
      active={tab}
      onSelect={select}
      actions={<button type="button" className="btn btn-outline" onClick={() => { void load(); setReloads((n) => n + 1); }} disabled={refreshing}><RefreshCw className={refreshing ? 'animate-spin' : ''} />Refresh</button>}
    >
      {notice && <Notice tone={notice.tone} className="mb-5" onDismiss={() => setNotice(null)}>{notice.text}</Notice>}
      {!data && !loadError && <PageLoader label="Loading admin data…" />}
      {loadError && !data && <div className="rounded-3xl border border-line bg-white"><ErrorState message={loadError} onRetry={() => void load()} /></div>}

      {data && (
        <>
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Metric label="Awaiting review" value={counts.pending} hint="Listings in the queue" icon={ListChecks} onClick={() => { setListingTab('PENDING_REVIEW'); select('listings'); }} />
                <Metric label="Published" value={counts.live} hint="Visible to the public" icon={Building2} onClick={() => { setListingTab('APPROVED'); select('listings'); }} />
                <Metric label="Members" value={counts.members} hint={`${counts.owners} owners · ${counts.newMembers} new in 30 days`} icon={Users} onClick={() => select('users')} />
                <Metric label="Revenue" value={money(counts.revenue)} hint={`${counts.paid} paid · after refunds`} icon={CreditCard} onClick={() => select('payments')} />
              </div>
              {counts.openReports > 0 && <Notice tone="warning"><Flag className="inline size-4" /> {counts.openReports} listing report{counts.openReports === 1 ? '' : 's'} from visitors to check. <button type="button" className="link font-semibold" onClick={() => select('reports')}>Open reported listings</button></Notice>}
              <div className="grid gap-6 xl:grid-cols-2">
                <section className="panel">
                  <div className="flex items-center justify-between"><h2 className="text-lg font-bold">Review queue</h2><button type="button" className="link text-sm" onClick={() => { setListingTab('PENDING_REVIEW'); select('listings'); }}>Open queue</button></div>
                  <div className="mt-4">{counts.pending ? listingList(queuePreview.data?.items ?? []) : <EmptyState icon={ListChecks} title="All caught up">New submissions will appear here.</EmptyState>}</div>
                </section>
                <section className="panel">
                  <div className="flex items-center justify-between"><h2 className="text-lg font-bold">New messages</h2><button type="button" className="link text-sm" onClick={() => select('messages')}>All messages</button></div>
                  <div className="mt-4">
                    {counts.newMessages ? (
                      <ul className="space-y-2">{data.messages.filter((m) => m.status === 'NEW').slice(0, 4).map((m) => (
                        <li key={m.id} className="rounded-xl bg-canvas p-3"><p className="text-sm font-bold">{m.name} <span className="font-normal text-muted">· {relativeDate(m.created_at)}</span></p><p className="mt-1 line-clamp-2 text-sm text-muted">{m.message}</p></li>
                      ))}</ul>
                    ) : <EmptyState icon={Inbox} title="No new messages">Contact form messages appear here.</EmptyState>}
                  </div>
                </section>
              </div>
              <section className="panel">
                <h2 className="text-lg font-bold">Recent activity</h2>
                {recentActivity.data?.items.length ? (
                  <ul className="mt-4 divide-y divide-line">{recentActivity.data.items.map((a) => (
                    <li key={a.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span className="font-semibold">{a.action.replaceAll('_', ' ').toLowerCase()}</span><span className="text-muted">{a.actor_email || 'System'} · {relativeDate(a.created_at)}</span></li>
                  ))}</ul>
                ) : <p className="mt-3 text-sm text-muted">No activity recorded yet.</p>}
              </section>
            </div>
          )}

          {tab === 'listings' && (
            <div>
              <div className="scrollbar-none -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="group" aria-label="Listing status">
                {listingTabs.map((t) => {
                  const stateCounts = listingsPage.data?.counts ?? {};
                  const n = t.value ? stateCounts[t.value] ?? 0 : Object.values(stateCounts).reduce((a, b) => a + b, 0);
                  return (
                    <button key={t.label} type="button" aria-pressed={listingTab === t.value} onClick={() => { setListingTab(t.value); setListingPage(1); }} className="shrink-0 rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-muted aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white">
                      {t.label} {listingsPage.data && <span className="opacity-70">{n}</span>}
                    </button>
                  );
                })}
              </div>
              <label className="field-icon mb-4 block">
                <span className="sr-only">Search listings</span>
                <Search aria-hidden="true" />
                <input className="field" placeholder="Search title, locality, owner name, email or phone" value={listingQuery} onChange={(e) => { setListingQuery(e.target.value); setListingPage(1); }} />
              </label>
              {listingsPage.error && <Notice tone="error" className="mb-4">{listingsPage.error}</Notice>}
              {listingsPage.loading && !listingsPage.data ? <PageLoader label="Loading listings…" /> : listingsPage.data?.items.length ? listingList(listingsPage.data.items) : <div className="rounded-2xl border border-line bg-white"><EmptyState icon={Building2} title="No listings here">{listingTab === 'PENDING_REVIEW' && !listingQuery ? 'Nothing is waiting for review.' : 'Try a different status or search.'}</EmptyState></div>}
              {listingsPage.data && <Pagination page={listingPage} total={listingsPage.data.total} pageSize={PAGE} onPage={(n) => { setListingPage(n); window.scrollTo({ top: 0 }); }} />}
            </div>
          )}

          {tab === 'unlocks' && <AdminUnlocks onChanged={load} refreshKey={reloads} />}
          {tab === 'reports' && <AdminReports onOpenListing={(id) => void openListing(id)} onChanged={load} refreshKey={reloads} />}
          {tab === 'referrals' && <AdminReferrals />}
          {tab === 'users' && (
            <div className="space-y-5">
              <div className="grid gap-3 md:grid-cols-3">
                {[
                  { title: 'Customer', copy: 'Browses, saves and contacts owners. Everyone starts as a customer.' },
                  { title: 'Owner', copy: 'Becomes an owner automatically when they list a property.' },
                  { title: 'Admin', copy: 'Runs this console. Admins cannot be blocked or restricted here.' },
                ].map((r) => <div key={r.title} className="rounded-2xl border border-line bg-white p-4"><p className="font-bold">{r.title}</p><p className="mt-1 text-sm text-muted">{r.copy}</p></div>)}
              </div>
              <Notice tone="info">New users receive the initial property credits configured in Settings. Use Adjust credits for a specific customer to add or remove available credits. Already unlocked properties remain accessible. Stop listing prevents changes; Block stops account access. Delete user removes the Firebase login and Vilha profile, archives owned listings and retains payment/audit history.</Notice>
              <DataTable<Member>
                label="people by name, email or phone"
                rows={peoplePage.data?.items ?? []}
                rowKey={(u) => u.firebase_uid}
                statusColumn="Status"
                server={{ total: peoplePage.data?.total ?? 0, page: people.page, pageSize: PAGE, loading: peoplePage.loading, query: people.query, onQuery: (query) => setPeople((v) => ({ ...v, query, page: 1 })), onPage: (page) => setPeople((v) => ({ ...v, page })), status: people.status, statuses: ['ACTIVE', 'BLOCKED'], onStatus: (status) => setPeople((v) => ({ ...v, status, page: 1 })) }}
                toolbar={<button type="button" className="btn btn-outline shrink-0" disabled={busy} onClick={() => void download('/v1/manage/export/users', 'vilha-members.csv')}><Download />Download CSV</button>}
                columns={[
                  { label: 'Member', value: (u) => `${u.display_name} ${u.email} ${u.phone || ''}`, render: (u) => <><button type="button" className="text-left font-bold text-sky hover:underline" onClick={() => openMember(u.firebase_uid)}>{u.display_name}</button><small>{u.email}</small><small>{u.phone ? `+91 ${u.phone}` : 'No phone'}</small></> },
                  { label: 'Type', value: (u) => u.role, render: (u) => <span className="flex flex-wrap gap-1.5"><StatusBadge value={u.role} />{u.is_main_admin === 1 && <span className="badge badge-brand">Main admin</span>}{Boolean(u.listing_restricted) && <span className="badge badge-warning">Listing stopped</span>}</span> },
                  { label: 'Status', value: (u) => u.status, render: (u) => u.deletion_pending?<span className="badge badge-warning">Deletion pending</span>:<StatusBadge value={u.status} /> },
                  { label: 'Listings', value: (u) => String(u.listing_count) },
                  { label: 'Credits', value: (u) => String(u.available_credits??0), render:(u)=>u.role==='ADMIN'?<span className="text-muted">Not used</span>:<span className="flex flex-col gap-2"><strong>{u.available_credits??0} credits</strong>{u.role!=='ADMIN'&&!u.deletion_pending&&<button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={()=>setCreditMember(u)}>Adjust credits</button>}</span> },
                  { label: 'Joined', value: (u) => date(u.created_at) },
                  {
                    label: 'Actions', value: () => '', render: (u) => (
                      <span className="flex flex-wrap gap-2">
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => openMember(u.firebase_uid)}>View</button>
                        {profile?.isMainAdmin && u.firebase_uid !== profile.uid && u.is_main_admin !== 1 && !u.deletion_pending && (u.role === 'ADMIN' || u.status === 'ACTIVE') && (
                          <button type="button" className={`btn btn-sm ${u.role === 'ADMIN' ? 'btn-danger-outline' : 'btn-outline'}`} disabled={busy}
                            onClick={() => setConfirm(u.role === 'ADMIN' ? {
                              title: `Remove admin access from ${u.display_name}?`,
                              description: `${u.display_name} (${u.email}) will lose the admin console and be signed out. They become ${u.listing_count > 0 ? 'an owner (they keep their listings)' : 'a customer'}.`,
                              label: 'Remove admin',
                              action: () => perform(`/v1/manage/users/${encodeURIComponent(u.firebase_uid)}/admin`, 'PATCH', { admin: false }, 'Admin access removed.'),
                            } : {
                              title: `Make ${u.display_name} an admin?`,
                              description: `${u.display_name} (${u.email}) will get the full admin console: approve and delete listings, manage people, credits, plans and settings. Only make people you trust admins. You can remove it later.`,
                              label: 'Make admin',
                              action: () => perform(`/v1/manage/users/${encodeURIComponent(u.firebase_uid)}/admin`, 'PATCH', { admin: true }, 'This member is now an admin.'),
                            })}>{u.role === 'ADMIN' ? 'Remove admin' : 'Make admin'}</button>
                        )}
                        {u.role !== 'ADMIN' && u.firebase_uid !== profile?.uid && (<>
                        <button type="button" className="btn btn-outline btn-sm" disabled={busy||Boolean(u.deletion_pending)}
                          onClick={() => setConfirm({
                            title: u.listing_restricted ? 'Allow listing again?' : 'Stop this member listing?',
                            description: u.listing_restricted ? `${u.display_name} will be able to create and edit listings again.` : `${u.display_name} can still browse and contact owners, but cannot create or edit listings. Existing listings stay as they are — archive them from Listings if needed.`,
                            label: u.listing_restricted ? 'Allow listing' : 'Stop listing',
                            action: () => perform(`/v1/manage/users/${u.firebase_uid}/listing`, 'PATCH', { restricted: !u.listing_restricted }, u.listing_restricted ? 'Listing allowed again.' : 'Listing stopped for this member.'),
                          })}>{u.listing_restricted ? 'Allow listing' : 'Stop listing'}</button>
                        <button type="button" className={`btn btn-sm ${u.status === 'BLOCKED' ? 'btn-outline' : 'btn-danger-outline'}`} disabled={busy||Boolean(u.deletion_pending)}
                          onClick={() => setConfirm({
                            title: u.status === 'BLOCKED' ? 'Unblock this account?' : 'Block this account?',
                            description: u.status === 'BLOCKED' ? `${u.display_name} will be able to sign in again.` : `${u.display_name} will be signed out everywhere and cannot use Vilha until unblocked. Their listings stay as they are; archive them separately if needed.`,
                            label: u.status === 'BLOCKED' ? 'Unblock' : 'Block account',
                            action: () => perform(`/v1/admin/users/${u.firebase_uid}/${u.status === 'BLOCKED' ? 'unblock' : 'block'}`, 'POST', {}, u.status === 'BLOCKED' ? 'Account unblocked.' : 'Account blocked and sessions revoked.'),
                          })}>{u.status === 'BLOCKED' ? 'Unblock' : 'Block'}</button>
                        <button type="button" className="btn btn-danger-outline btn-sm" disabled={busy} onClick={()=>setConfirm({title:u.deletion_pending?'Retry account deletion?':'Permanently delete this user?',description:`Delete ${u.display_name} (${u.email}) from Firebase sign-in and remove their Vilha profile from People. ${u.listing_count} owned listing(s) will be archived. Available credits and account access will be revoked. Payment and audit history will be retained without their profile name, email or phone. This cannot be undone.`,label:u.deletion_pending?'Retry deletion':'Delete user',action:async()=>{const ok=await perform(`/v1/manage/users/${encodeURIComponent(u.firebase_uid)}`,'DELETE',{confirmUid:u.firebase_uid},'User deleted from Firebase and Vilha People.');if(!ok)await load();return ok;}})}><Trash2 />{u.deletion_pending?'Retry deletion':'Delete user'}</button>
                        </>)}
                      </span>
                    ),
                  },
                ]}
              />
            </div>
          )}

          {tab === 'messages' && (data.messages.length ? (
            <ul className="space-y-3">
              {data.messages.map((m) => (
                <li key={m.id} className={`rounded-2xl border bg-white p-5 ${m.status === 'NEW' ? 'border-sky/40' : 'border-line'}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-bold">{m.name} <span className="badge ml-1">{m.topic.toLowerCase()}</span></p>
                      <p className="text-sm text-muted"><a className="link" href={`mailto:${m.email}`}>{m.email}</a>{m.phone && <> · <a className="link" href={`tel:${m.phone}`}>{m.phone}</a></>} · {date(m.created_at)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge value={m.status} />
                      <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => perform(`/v1/manage/messages/${m.id}`, 'PATCH', { retentionHold: !m.retention_hold }, m.retention_hold ? 'Retention hold removed.' : 'Message retained for dispute or evidence.')}>{m.retention_hold ? 'Remove retention hold' : 'Keep for dispute'}</button>
                      <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => perform(`/v1/manage/messages/${m.id}`, 'PATCH', { status: m.status === 'NEW' ? 'HANDLED' : 'NEW' }, 'Message updated.')}>
                        {m.status === 'NEW' ? 'Mark handled' : 'Mark new'}
                      </button>
                    </div>
                  </div>
                  <p className="mt-3 whitespace-pre-line rounded-xl bg-canvas p-4 text-[15px] leading-relaxed">{m.message}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <a className="btn btn-primary btn-sm" href={`mailto:${m.email}?subject=${encodeURIComponent('Re: your message to Vilha')}&body=${encodeURIComponent(`Hi ${m.name.split(' ')[0]},\n\nThank you for contacting Vilha.\n\n\n\n— Vilha support\nvilha.in · +91 99941 15566\n\n> ${m.message.split('\n').join('\n> ')}`)}`}><Mail />Reply by email</a>
                    {m.phone && (() => {
                      const digits = m.phone.replace(/\D/g, '').replace(/^0+/, '');
                      const wa = digits.length === 10 ? `91${digits}` : digits;
                      return <a className="btn btn-sm bg-[#1fa855] text-white hover:bg-[#178f47]" href={`https://wa.me/${wa}?text=${encodeURIComponent(`Hi ${m.name.split(' ')[0]}, this is Vilha support replying to your message: `)}`} target="_blank" rel="noopener noreferrer"><MessageCircle />Reply on WhatsApp</a>;
                    })()}
                  </div>
                  <p className="mt-2 text-xs text-muted">After replying, tap <b>Mark handled</b>.</p>
                </li>
              ))}
            </ul>
          ) : <div className="rounded-2xl border border-line bg-white"><EmptyState icon={Mail} title="No messages yet">Messages sent through the contact page appear here.</EmptyState></div>)}

          {tab === 'plans' && (
            <div className="space-y-10">
              <section className="panel"><h2 className="text-xl font-bold">Free account</h2><p className="mt-2">{data.settings.initial_property_credits??4} initial credits for each new user.</p><p className="mt-2 text-sm text-muted">Mark individual properties FREE in Listings. FREE properties never spend credits.</p><button type="button" className="btn btn-outline mt-3" onClick={()=>select('settings')}>Edit initial credits</button></section>
              {(['CUSTOMER', 'OWNER'] as const).map((audience) => {
                const rows = data.plans.filter((p) => (audience === 'OWNER') === (p.access_mode === 'LISTING_ALLOWANCE'));
                return (
                  <section key={audience}>
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <h2 className="text-xl font-bold">{audience === 'CUSTOMER' ? 'Plans for buyers and tenants' : 'Plans for owners'}</h2>
                        <p className="mt-1 text-sm text-muted">{audience === 'CUSTOMER' ? 'Credit packs. Buyers spend credits to unlock a property; unused credits expire when the pack’s time runs out.' : data.settings.owner_listing_limit_enabled === true ? 'Extra listings on top of the free allowance. Shown to owners now.' : 'Extra listings for owners. Owners only see these when “Limit owner listings” is turned on in Settings.'}</p>
                      </div>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => setPlanEdit({ audience })}><Plus />New {audience === 'CUSTOMER' ? 'customer' : 'owner'} plan</button>
                    </div>
                    {rows.length ? (
                      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                        {rows.map((p) => (
                          <article key={p.id} className="panel flex flex-col">
                            <div className="flex items-center justify-between gap-2"><h3 className="text-lg font-bold">{p.name}</h3><StatusBadge value={p.active ? 'ACTIVE' : 'INACTIVE'} /></div>
                            <p className="mt-3 text-2xl font-extrabold">{p.price_minor ? money(p.price_minor) : 'Free'}</p>
                            <p className="mt-1 text-sm text-muted">{p.access_mode === 'LIMITED_PROPERTIES' ? `${data.settings.customer_free_unlocks ?? 5} free-to-view properties` : p.access_mode === 'PROPERTY_CREDITS' ? `${p.credit_limit} property credits - ${p.duration_days*24} hours - taxes included` : p.access_mode === 'UNLIMITED_PROPERTIES' ? `Unlimited for ${p.duration_days} days` : `${p.listing_allowance ?? 1} extra listings · ${p.duration_days} days`}</p>
                            <p className="mt-3 flex-1 text-sm text-muted">{p.description}</p>
                            {Boolean(p.purchases) && <p className="mt-3 text-xs text-subtle">{p.purchases} purchase{p.purchases === 1 ? '' : 's'} — can be turned off but not deleted</p>}
                            <div className="mt-5 flex flex-wrap gap-2">
                              <button type="button" className="btn btn-outline btn-sm" onClick={() => setPlanEdit({ ...p })}><Pencil />Edit</button>
                              {p.access_mode !== 'LIMITED_PROPERTIES' && (
                                <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => perform(`/v1/manage/plans/${p.id}`, 'PATCH', { name: p.name, description: p.description, priceMinor: p.price_minor, durationDays: p.duration_days, creditLimit:p.credit_limit, active: !p.active }, p.active ? 'Plan turned off. It is no longer offered.' : 'Plan turned on.')}>
                                  {p.active ? 'Turn off' : 'Turn on'}
                                </button>
                              )}
                              {/* Purchased plans must be kept for payment records, so only unused plans offer Delete. */}
                              {p.access_mode !== 'LIMITED_PROPERTIES' && !p.purchases && (
                                <button type="button" className="btn btn-danger-outline btn-sm" disabled={busy} onClick={() => setConfirm({ title: `Delete ${p.name}?`, description: 'The plan will be removed permanently. This cannot be undone.', label: 'Delete plan', action: () => perform(`/v1/manage/plans/${p.id}`, 'DELETE', {}, 'Plan deleted.') })}>
                                  <Trash2 />Delete
                                </button>
                              )}
                            </div>
                          </article>
                        ))}
                      </div>
                    ) : <div className="mt-4 rounded-2xl border border-dashed border-line bg-white"><EmptyState icon={Ticket} title="No plans yet">Create one with the button above.</EmptyState></div>}
                  </section>
                );
              })}
            </div>
          )}

          {tab === 'payments' && (
            <>
              <div className="mb-6"><AdminRevenue refreshKey={reloads} /></div>
              <div className="panel mb-6 flex flex-wrap items-end gap-3">
                <div className="w-full"><h2 className="text-lg font-bold">Download payments</h2><p className="text-sm text-muted">CSV for your accounts or tax filing. Leave the dates empty for all payments. Dates are India dates.</p></div>
                <label><span className="label">From</span><input className="field" type="date" value={pay.from} onChange={(e) => setPay((v) => ({ ...v, from: e.target.value }))} /></label>
                <label><span className="label">To</span><input className="field" type="date" value={pay.to} onChange={(e) => setPay((v) => ({ ...v, to: e.target.value }))} /></label>
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void download(`/v1/manage/export/payments?${new URLSearchParams({ from: pay.from, to: pay.to })}`, 'vilha-payments.csv')}><Download />Download CSV</button>
                <button type="button" className="btn btn-outline ml-auto" disabled={busy} onClick={()=>void reconcilePayments()}><RefreshCw className={busy?'animate-spin':''}/>Recheck Cashfree payments</button>
              </div>
              <Notice tone="info" className="mb-4">Payments activate only after verified provider confirmation. Issue refunds in the payment provider’s dashboard. Verified refund notifications update these records. Historical Razorpay payments keep their original references.</Notice>
              <DataTable<Payment>
                label="payments by email, phone or order ID" rows={paymentsPage.data?.items ?? []} rowKey={(p) => p.id} statusColumn="Status"
                server={{ total: paymentsPage.data?.total ?? 0, page: pay.page, pageSize: PAGE, loading: paymentsPage.loading, query: pay.query, onQuery: (query) => setPay((v) => ({ ...v, query, page: 1 })), onPage: (page) => setPay((v) => ({ ...v, page })), status: pay.status, statuses: paymentsPage.data?.statuses ?? [], onStatus: (status) => setPay((v) => ({ ...v, status, page: 1 })) }}
                columns={[
                  { label: 'Customer', value: (p) => p.email, render: (p) => p.user_uid ? <button type="button" className="text-left font-semibold text-sky hover:underline" onClick={() => openMember(p.user_uid!)}>{p.email}</button> : p.email },
                  { label: 'Provider', value: (p) => p.provider||'RAZORPAY', render: (p) => <>{p.provider||'RAZORPAY'}{p.provider==='CASHFREE'&&p.provider_order_id&&<PaymentMethodsCheck orderId={p.provider_order_id}/>}</> },
                  { label: 'Plan', value: (p) => `${p.plan_name} ${p.provider_order_id||p.razorpay_order_id} ${p.provider_payment_id||p.razorpay_payment_id||''}`, render: (p) => <>{p.plan_name}<small>{p.provider_order_id||p.razorpay_order_id}</small>{(p.provider_payment_id||p.razorpay_payment_id)&&<small>{p.provider_payment_id||p.razorpay_payment_id}</small>}</> },
                  { label: 'Amount', value: (p) => money(p.amount_minor) },
                  { label: 'Status', value: (p) => p.status, render: (p) => <StatusBadge value={p.status} /> },
                  { label: 'Date', value: (p) => dateTime(p.created_at) },
                ]}
              />
            </>
          )}

          {tab === 'subscriptions' && (
            <DataTable<Subscription>
              label="subscriptions" rows={subsPage.data?.items ?? []} rowKey={(s) => s.id} statusColumn="Status"
              server={{ total: subsPage.data?.total ?? 0, page: subs.page, pageSize: PAGE, loading: subsPage.loading, query: subs.query, onQuery: (query) => setSubs({ query, page: 1 }), onPage: (page) => setSubs((v) => ({ ...v, page })) }}
              columns={[
                { label: 'Customer', value: (s) => s.email },
                { label: 'Plan', value: (s) => s.plan_name },
                { label: 'Status', value: (s) => s.status, render: (s) => <StatusBadge value={s.status} /> },
                { label: 'Started', value: (s) => date(s.starts_at) },
                { label: 'Expires', value: (s) => date(s.expires_at) },
              ]}
            />
          )}

          {tab === 'activity' && (
            <DataTable<ActivityRow>
              label="audit log" rows={auditPage.data?.items ?? []} rowKey={(a) => a.id}
              server={{ total: auditPage.data?.total ?? 0, page: audit.page, pageSize: PAGE, loading: auditPage.loading, query: audit.query, onQuery: (query) => setAudit({ query, page: 1 }), onPage: (page) => setAudit((v) => ({ ...v, page })) }}
              columns={[
                { label: 'Action', value: (a) => a.action.replaceAll('_', ' ').toLowerCase(), render: (a) => <strong className="capitalize">{a.action.replaceAll('_', ' ').toLowerCase()}</strong> },
                { label: 'By', value: (a) => a.actor_email || 'System' },
                { label: 'Target', value: (a) => `${a.target_type} ${a.target_id || ''}`, render: (a) => <>{a.target_type}<small className="font-mono">{a.target_id?.slice(0, 12)}</small></> },
                { label: 'When', value: (a) => dateTime(a.created_at) },
              ]}
            />
          )}

          {tab === 'settings' && <div className="mb-6"><AdminStorage /></div>}
          {tab === 'settings' && <SettingsForm settings={data.settings} busy={busy} onSave={(values) => perform('/v1/manage/settings', 'PATCH', values, 'Marketplace settings saved.')} />}
        </>
      )}

      {detail && (
        <Modal
          variant="drawer"
          title={detail.title}
          description={`${typeLabel(detail.property_type)} · ${detail.purpose === 'RENT' ? 'For rent' : 'For sale'} · ${detail.locality}`}
          onClose={() => { if (!busy) setDetail(null); }}
          footer={(
            <>
              {detail.state === 'APPROVED' && <Link to={`/properties/${detail.slug}`} className="btn btn-ghost" target="_blank">View public page</Link>}
              {detail.state !== 'ARCHIVED' && <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setEditingListing(true)}><Pencil />Edit details</button>}
              <button type="button" className="btn btn-danger" disabled={busy} onClick={() => setConfirm({ title: 'Delete this listing permanently?', description: `“${detail.title}” will be removed for good, together with its ${detail.images.length} photo${detail.images.length === 1 ? '' : 's'}, all enquiries about it and customers' saved copies. This cannot be undone. To hide it but keep the records, use Archive instead.`, label: 'Delete permanently', action: async () => { if (await perform(`/v1/manage/listings/${detail.id}`, 'DELETE', {}, `“${detail.title}” was deleted.`)) setDetail(null); } })}><Trash2 />Delete</button>
              {detail.state !== 'ARCHIVED' && <button type="button" className="btn btn-danger-outline" disabled={busy} onClick={() => setConfirm({ title: 'Archive this listing?', description: 'It will be removed from public search. Records are kept and it can be restored later.', label: 'Archive', action: () => listingAction('archive') })}>Archive</button>}
              {['PENDING_REVIEW', 'APPROVED'].includes(detail.state) && <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setReturnReason('')}>Return for changes</button>}
              {detail.state === 'ARCHIVED' && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => listingAction('restore')}>Restore to review</button>}
              {detail.state === 'PENDING_REVIEW' && <button type="button" className="btn btn-accent" disabled={busy} onClick={() => listingAction('publish')}>{busy && <span className="spinner" />}Approve & publish</button>}
            </>
          )}
        >
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-3"><StatusBadge value={detail.state} /><span className="text-xl font-extrabold">{money(detail.price_minor)}</span><span className="text-muted">{area(detail.area_sqft, detail.property_type === 'Plot')}</span></div>
            {detail.rejection_reason && <Notice tone="warning"><strong>Previous reviewer note:</strong> {detail.rejection_reason}</Notice>}
            <ListingStats listingId={detail.id} refreshKey={detailReload} />
            <ListingPromotion listingId={detail.id} published={detail.state === 'APPROVED'} featuredUntil={detail.featured_until} promotedUntil={detail.promoted_until} onChanged={async () => { await openListing(detail.id); setDetailReload((n) => n + 1); setReloads((n) => n + 1); }} />
            {detail.state === 'APPROVED' && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line p-4">
                <div>
                  <p className="flex items-center gap-2 font-bold"><Gift className="size-4 text-success" />FREE property</p>
                  <p className="mt-0.5 text-sm text-muted">{detail.free_preview?'FREE: everyone can access this property without spending credits.':'Mark this property FREE to allow access without credits. Other listings stay unchanged.'}</p>
                </div>
                <button type="button" className={`btn btn-sm ${detail.free_preview ? 'btn-outline' : 'btn-primary'}`} disabled={busy}
                  onClick={async () => { if (await perform(`/v1/manage/listings/${detail.id}/free`, 'PATCH', { free: !detail.free_preview }, detail.free_preview ? 'Removed from free-to-view.' : 'Property is now FREE.')) setDetail({ ...detail, free_preview: detail.free_preview ? 0 : 1 }); }}>
                  {detail.free_preview ? 'Remove from free' : 'Make property FREE'}
                </button>
              </div>
            )}
            <div className="rounded-2xl border border-line p-4"><label><span className="label">Property credit cost</span><input className="field" type="number" min={1} max={1000} value={detail.credit_cost??1} onChange={e=>setDetail({...detail,credit_cost:Number(e.target.value)})}/></label><p className="help">Only used when the property is paid. FREE properties cost 0. Existing unlocks stay valid unless an administrator locks them again.</p><button type="button" className="btn btn-outline mt-3" disabled={busy} onClick={()=>perform(`/v1/manage/listings/${detail.id}/credits`,'PATCH',{creditCost:detail.credit_cost??1},'Property credit cost saved.')}>Save credit cost</button></div>
            <div>
              <h3 className="text-sm font-bold uppercase tracking-wider text-muted">Photos ({detail.images.length})</h3>
              {detail.images.length ? (
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">{detail.images.map((img, i) => (
                  <div key={img.id} className="relative aspect-[4/3] overflow-hidden rounded-xl">
                    <PrivateImage id={img.id} alt={`Photo ${i + 1}`} />
                    {img.width && img.height ? <span className={`badge absolute bottom-1.5 left-1.5 ${Math.max(img.width, img.height) < 1000 ? 'badge-warning' : 'badge-glass'}`}>{img.width}×{img.height}{Math.max(img.width, img.height) < 1000 ? ' · low' : ''}</span> : null}
                  </div>
                ))}</div>
              ) : <p className="mt-2 text-sm text-muted">No photos were added.</p>}
            </div>
            <PhotoVisibilityControls listingId={detail.id} images={detail.property_type==='Plot'?detail.images.map(image=>({...image,category:'LAND'})):detail.images}/>
            <div>
              <h3 className="text-sm font-bold uppercase tracking-wider text-muted">Description</h3>
              <p className="mt-2 whitespace-pre-line text-[15px] leading-relaxed">{detail.description}</p>
            </div>
            <dl className="grid gap-4 rounded-2xl bg-canvas p-4 text-sm sm:grid-cols-2">
              <div><dt className="font-semibold text-muted">Owner</dt><dd className="mt-0.5 font-semibold"><button type="button" className="text-sky hover:underline" onClick={() => { const uid = (detail as ListingDetail & { owner_uid?: string }).owner_uid; if (uid) { setDetail(null); openMember(uid); } }}>{detail.owner_name}</button><br />{detail.owner_email}<br />{detail.owner_phone ? `+91 ${detail.owner_phone}` : 'No phone'}</dd></div>
              <div><dt className="font-semibold text-muted">Private address</dt><dd className="mt-0.5 font-semibold">{detail.private_address}</dd></div>{detail.private_latitude!=null&&detail.private_longitude!=null&&<div><dt className="font-semibold text-muted">Private coordinates</dt><dd>{detail.private_latitude}, {detail.private_longitude}</dd></div>}
              {detail.property_type !== 'Plot' && <div><dt className="font-semibold text-muted">Bedrooms / bathrooms</dt><dd className="mt-0.5 font-semibold">{detail.bedrooms ?? '—'} / {detail.bathrooms ?? '—'}</dd></div>}
              {detail.furnishing && <div><dt className="font-semibold text-muted">Furnishing</dt><dd className="mt-0.5 font-semibold">{detail.furnishing}</dd></div>}
              {detail.property_type === 'Plot' && landRows(landFromRow(detail)).map(([label,value])=><div key={label}><dt className="font-semibold text-muted">{label}</dt><dd className="mt-0.5 font-semibold">{value}</dd></div>)}
              {detail.property_type !== 'Plot' && <div><dt className="font-semibold text-muted">House facing</dt><dd className="mt-0.5 font-semibold">{facingLabel(detail.facing)}</dd></div>}
              {detail.property_type !== 'Plot' && <div><dt className="font-semibold text-muted">Open sides</dt><dd className="mt-0.5 font-semibold">{openSidesCountLabel(detail.open_sides)}{detail.open_sides?.length ? ` (${openSidesLabel(detail.open_sides)})` : ''}</dd></div>}
              {detail.property_type !== 'Plot' && ([
                ['Property age', propertyAgeLabel(detail.property_age)], ['Floor', floorLabel(detail.floor_number)], ['Parking', parkingLabel(detail.parking)],
                ['Amenities', AMENITIES.filter((a) => detail.amenities?.includes(a.value)).map((a) => a.label).join(', ') || NOT_SPECIFIED],
                ...(detail.purpose === 'RENT' ? [['Security deposit', depositLabel(detail.deposit_minor)], ['Available', availableLabel(detail.available_from)], ['Preferred tenant', tenantLabel(detail.tenant_preference)], ['Pets', petsLabel(detail.pets_allowed == null ? null : detail.pets_allowed === 1)]] : []),
              ] as [string, string][]).map(([label, value]) => <div key={label}><dt className="font-semibold text-muted">{label}</dt><dd className="mt-0.5 font-semibold">{value}</dd></div>)}
              <div className="sm:col-span-2"><dt className="font-semibold text-muted">Nearby places</dt><dd className="mt-0.5 font-semibold">{NEARBY_PLACES.filter((n) => typeof detail.nearby?.[n.value] === 'number').map((n) => `${n.label} ${distanceLabel(detail.nearby![n.value])}`).join(', ') || NOT_SPECIFIED}</dd></div>
            </dl>
            <p className="text-xs text-muted">Publishing approves the listing content. Photo visibility follows the free/package settings. It does not certify ownership or condition.</p>
          </div>
        </Modal>
      )}

      {returnReason !== null && detail && (
        <Modal title="Return for changes" onClose={() => { if (!busy) setReturnReason(null); }} footer={(
          <>
            <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setReturnReason(null)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={busy || returnReason.trim().length < 5} onClick={() => listingAction('return', returnReason.trim())}>Send to owner</button>
          </>
        )}>
          <label>
            <span className="label">What should the owner change?</span>
            <textarea className="field" value={returnReason} onChange={(e) => setReturnReason(e.target.value)} maxLength={1000} placeholder="e.g. Please add at least one photo of the front of the house and correct the area." />
            <span className="help">The owner sees this note in their dashboard. Minimum 5 characters.</span>
          </label>
        </Modal>
      )}

      {memberUid && <AdminMember uid={memberUid} onClose={() => setMemberUid(null)} onOpenListing={(id) => void openListing(id)} onChanged={() => { void load(); setReloads((n) => n + 1); }} />}
      {editingListing && detail && <ListingEditForm listing={detail as unknown as Parameters<typeof ListingEditForm>[0]['listing']} onClose={() => setEditingListing(false)} onSaved={async (fields) => { setEditingListing(false); setNotice({ tone: 'success', text: fields.length ? 'Listing details saved.' : 'No changes to save.' }); await openListing(detail.id); setReloads((n) => n + 1); }} />}
      {creditMember&&<CreditAdjustment member={creditMember} busy={busy} onClose={()=>{if(!busy)setCreditMember(null)}} onSave={async body=>{setBusy(true);try{await api(`/v1/manage/users/${creditMember.firebase_uid}/credits`,{method:'POST',body:JSON.stringify(body)},await token());setNotice({tone:'success',text:'Customer credits updated.'});await load();setCreditMember(null);}finally{setBusy(false)}}}/>}
      {planEdit && <PlanEditor plan={planEdit} busy={busy} onClose={() => setPlanEdit(null)} onSave={async (body) => { const ok = 'id' in planEdit ? await perform(`/v1/manage/plans/${planEdit.id}`, 'PATCH', body, 'Plan updated.') : await perform('/v1/manage/plans', 'POST', body, 'Plan created.'); if (ok) setPlanEdit(null); }} />}
      {confirm && <ConfirmDialog title={confirm.title} description={confirm.description} confirmLabel={confirm.label} onClose={() => setConfirm(null)} onConfirm={confirm.action} />}
    </Workspace>
  );
}

function PlanEditor({ plan, busy, onClose, onSave }: { plan: Plan | NewPlan; busy: boolean; onClose: () => void; onSave: (body: unknown) => Promise<void> }) {
  const existing = 'id' in plan ? plan : null;
  const audience = existing ? (existing.access_mode === 'LISTING_ALLOWANCE' ? 'OWNER' : 'CUSTOMER') : (plan as NewPlan).audience;
  const free = existing?.access_mode === 'LIMITED_PROPERTIES';
  const [form, setForm] = useState({
    name: existing?.name ?? '', description: existing?.description ?? '', price: existing ? String(existing.price_minor / 100) : '',
    days: existing ? String(existing.duration_days) : '30', allowance: String(existing?.listing_allowance ?? 5), contacts:String(existing?.credit_limit??5), active: existing ? Boolean(existing.active) : true,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const body = { name: form.name.trim(), description: form.description.trim(), priceMinor: Math.round(Number(form.price) * 100), durationDays: Number(form.days), active: free ? true : form.active, ...(audience === 'OWNER' ? { listingAllowance: Number(form.allowance) } : {creditLimit:Number(form.contacts)}) };
    void onSave(existing ? body : { ...body, audience });
  };
  return (
    <Modal title={existing ? `Edit ${existing.name}` : audience === 'OWNER' ? 'New owner plan' : 'New customer plan'} description={audience === 'OWNER' ? 'Owners pay for extra active listings.' : 'Customers purchase property credits. A property unlock includes its photos and contact details. Prices include all applicable taxes.'} onClose={() => { if (!busy) onClose(); }}>
      <form onSubmit={submit} className="grid gap-4">
        <label><span className="label">Name</span><input className="field" required minLength={2} maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={audience === 'OWNER' ? 'e.g. Owner Plus' : 'e.g. Gold'} /></label>
        <label><span className="label">Description</span><textarea className="field" maxLength={1000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        <div className="grid grid-cols-2 gap-4">
          <label><span className="label">Price (₹)</span><input className="field" type="number" required min={free ? 0 : 1} step="0.01" disabled={free} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></label>
          <label><span className="label">Validity (days)</span><input className="field" type="number" required min={1} max={3650} disabled={free} value={form.days} onChange={(e) => setForm({ ...form, days: e.target.value })} /></label>
        </div>
        {audience === 'CUSTOMER' && !free && <label><span className="label">Property credits</span><input className="field" type="number" min={1} max={1000} required value={form.contacts} onChange={e=>setForm({...form,contacts:e.target.value})}/></label>}
        {audience === 'OWNER' && <label><span className="label">Extra listings included</span><input className="field" type="number" required min={1} max={1000} value={form.allowance} onChange={(e) => setForm({ ...form, allowance: e.target.value })} /></label>}
        {free ? <p className="help">This is a retired plan kept for history. Mark individual properties FREE in Listings.</p> : (
          <label className="flex items-center gap-3 text-sm font-semibold"><input type="checkbox" className="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />Offered to {audience === 'OWNER' ? 'owners' : 'customers'} now</label>
        )}
        {existing && <p className="help">Price changes apply to new purchases only. Existing plans keep their expiry date.</p>}
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy && <span className="spinner" />}{existing ? 'Save plan' : 'Create plan'}</button>
        </div>
      </form>
    </Modal>
  );
}

function SettingsForm({ settings, busy, onSave }: { settings: Settings; busy: boolean; onSave: (values: Settings) => Promise<boolean> }) {
  const initial = useMemo(() => ({
    contact_retention_days:String(settings.contact_retention_days??365),
    district: String(settings.district ?? ''),
    initial_property_credits:String(settings.initial_property_credits??4),
    free_photo_count:String(Math.max(1,Number(settings.free_photo_count??1))),
    max_property_images: String(settings.max_property_images ?? 10),
    max_owner_drafts:String(settings.max_owner_drafts??20),
    max_owner_listings:String(settings.max_owner_listings??50),
    max_owner_upload_mb:String(Number(settings.max_owner_upload_bytes??50000000)/1000000),
    max_total_upload_mb:String(Number(settings.max_total_upload_bytes??350000000)/1000000),
    owner_listing_limit_enabled: settings.owner_listing_limit_enabled === true,
    owner_free_quota: String(settings.owner_free_quota ?? 5),
    public_cover_photo: true,
    site_notice: String(settings.site_notice ?? ''),
    site_notice_enabled: settings.site_notice_enabled === true,
    site_notice_tone: settings.site_notice_tone === 'warning' ? 'warning' : 'info',
  }), [settings]);
  const [form, setForm] = useState(initial);
  useEffect(() => setForm(initial), [initial]);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  const save = (e: FormEvent) => {
    e.preventDefault();
    void onSave({
      contact_retention_days:Number(form.contact_retention_days),initial_property_credits:Number(form.initial_property_credits),free_photo_count:Number(form.free_photo_count),district: form.district.trim(), max_property_images: Number(form.max_property_images),
      max_owner_drafts:Number(form.max_owner_drafts),max_owner_listings:Number(form.max_owner_listings),
      max_owner_upload_bytes:Math.round(Number(form.max_owner_upload_mb)*1000000),max_total_upload_bytes:Math.round(Number(form.max_total_upload_mb)*1000000),
      owner_listing_limit_enabled: form.owner_listing_limit_enabled, owner_free_quota: Number(form.owner_free_quota), public_cover_photo: form.public_cover_photo,
      site_notice: form.site_notice.trim(), site_notice_enabled: form.site_notice_enabled && Boolean(form.site_notice.trim()), site_notice_tone: form.site_notice_tone,
    });
  };
  return (
    <form className="panel max-w-3xl space-y-8" onSubmit={save}>
      <section>
        <h2 className="flex items-center gap-2 text-lg font-bold"><Megaphone className="size-5" />Site notice</h2>
        <p className="help">A short message shown at the top of every page, e.g. holiday closures or maintenance. Save settings to apply.</p>
        <label className="mt-4 block"><span className="label">Message</span><textarea className="field" maxLength={300} value={form.site_notice} onChange={(e) => setForm({ ...form, site_notice: e.target.value })} placeholder="e.g. Our office is closed for Pongal, 14–16 January. Replies may be delayed." /><span className="help">{form.site_notice.length}/300 characters</span></label>
        <div className="mt-3 flex flex-wrap items-center gap-5">
          <label className="flex items-center gap-3 text-sm font-semibold"><input type="checkbox" className="checkbox" checked={form.site_notice_enabled} disabled={!form.site_notice.trim()} onChange={(e) => setForm({ ...form, site_notice_enabled: e.target.checked })} />Show on the website</label>
          <label className="flex items-center gap-2 text-sm"><span className="font-semibold">Style</span><select className="field !min-h-9 !w-auto !py-1.5" value={form.site_notice_tone} onChange={(e) => setForm({ ...form, site_notice_tone: e.target.value })}><option value="info">Information (blue)</option><option value="warning">Important (orange)</option></select></label>
        </div>
      </section>
      <section>
        <h2 className="text-lg font-bold">Marketplace</h2>
        <label className="mt-4 block"><span className="label">Support message retention (days)</span><input className="field" type="number" min={30} max={3650} required value={form.contact_retention_days} onChange={e=>setForm({...form,contact_retention_days:e.target.value})}/><span className="help">Default 365 days since last update. Messages marked Keep for dispute are retained until the hold is removed.</span></label>
        <div className="mt-4 grid gap-5 sm:grid-cols-2">
          <label><span className="label">District</span><input className="field" required value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} /><span className="help">Shown across the site and stamped on new listings.</span></label>
          <label><span className="label">Photos per listing</span><input className="field" required type="number" min={1} max={10} value={form.max_property_images} onChange={(e) => setForm({ ...form, max_property_images: e.target.value })} /><span className="help">Maximum photos an owner can upload (1–10).</span></label>
        </div>
      </section>
      <section>
        <h2 className="text-lg font-bold">Customers</h2>
        <div className="mt-4 grid gap-5 sm:grid-cols-2">
          <label><span className="label">Initial credits for new users</span><input className="field" required type="number" min={0} max={1000} value={form.initial_property_credits} onChange={e=>setForm({...form,initial_property_credits:e.target.value})}/><span className="help">Granted once when a new account is created. Changes apply to future accounts; signing in again never refills credits. FREE properties do not use credits.</span></label>

          <label><span className="label">Free photos on other listings</span><input className="field" type="number" required min={1} max={10} value={form.free_photo_count} onChange={e=>setForm({...form,free_photo_count:e.target.value})}/><span className="help">Includes the cover, which is always visible. Default 1: only the cover is free. Configure additional previews in the listing panel.</span></label>
          <label className="flex gap-3 self-start rounded-2xl border border-line p-4">
            <input type="checkbox" className="checkbox" checked disabled />
            <span><span className="block font-semibold">Cover photo is always visible</span><span className="help !mt-1">The first published photo stays visible to everyone, including after a manual access lock.</span></span>
          </label>
        </div>
      </section>
      <section>
        <h2 className="text-lg font-bold">Owners</h2>
        <label className="mt-4 flex gap-3 rounded-2xl border border-line p-4">
          <input type="checkbox" className="checkbox" checked={form.owner_listing_limit_enabled} onChange={(e) => setForm({ ...form, owner_listing_limit_enabled: e.target.checked })} />
          <span><span className="block font-semibold">Limit owner listings</span><span className="help !mt-1">Off: owners list free within the safety limits below. On: owners get the free number below, then need an owner plan (create them under Plans).</span></span>
        </label>
        <label className={`mt-4 block max-w-xs ${form.owner_listing_limit_enabled ? '' : 'opacity-50'}`}>
          <span className="label">Free listings per owner</span>
          <input className="field" type="number" min={1} max={1000} disabled={!form.owner_listing_limit_enabled} value={form.owner_free_quota} onChange={(e) => setForm({ ...form, owner_free_quota: e.target.value })} />
          <span className="help">Active (not archived) listings before an owner plan is needed.</span>
        </label>
      </section>
      <section>
        <h2 className="text-lg font-bold">Storage and safety</h2>
        <p className="help">These limits apply to free and paid accounts. Existing listings and photos are kept when a limit is reduced. Removing an unused draft photo releases its storage.</p>
        <div className="mt-4 grid gap-5 sm:grid-cols-2">
          <label><span className="label">Drafts and returned listings per owner</span><input className="field" required type="number" min={1} max={1000} value={form.max_owner_drafts} onChange={e=>setForm({...form,max_owner_drafts:e.target.value})}/></label>
          <label><span className="label">Non-archived listings per owner</span><input className="field" required type="number" min={1} max={10000} value={form.max_owner_listings} onChange={e=>setForm({...form,max_owner_listings:e.target.value})}/></label>
          <label><span className="label">Photo storage per owner (MB)</span><input className="field" required type="number" min={1.4} max={8000} step={0.1} value={form.max_owner_upload_mb} onChange={e=>setForm({...form,max_owner_upload_mb:e.target.value})}/></label>
          <label><span className="label">Total photo storage (MB)</span><input className="field" required type="number" min={1.4} max={1000000} step={0.1} value={form.max_total_upload_mb} onChange={e=>setForm({...form,max_total_upload_mb:e.target.value})}/><span className="help">Keep room for records and database overhead within your hosting plan.</span></label>
        </div>
      </section>
      <div className="flex items-center justify-between gap-3 border-t border-line pt-5">
        <span className="text-sm text-muted">{dirty ? 'You have unsaved changes' : 'All changes saved'}</span>
        <button className="btn btn-primary" disabled={busy || !dirty}>{busy && <span className="spinner" />}Save settings</button>
      </div>
    </form>
  );
}

function PhotoVisibilityControls({listingId,images}:{listingId:string;images:{id:string;status?:string;category?:string;free_visible?:number|null}[]}) {
  const {token}=useAuth();
  const [values,setValues]=useState<Record<string,string>>({});
  const [saving,setSaving]=useState('');
  const [error,setError]=useState('');
  const change=async(id:string,value:string)=>{
    setSaving(id);setError('');
    try{await api(`/v1/manage/listings/${listingId}/images/${id}/visibility`,{method:'PATCH',body:JSON.stringify({freeVisible:value==='DEFAULT'?null:value==='FREE'})},await token());setValues(old=>({...old,[id]:value}));}
    catch(error){setError(errorMessage(error));}finally{setSaving('');}
  };
  const coverId=images.find(image=>image.status==='PUBLISHED')?.id;
  return <section><h3 className="font-bold">Photo visibility</h3><p className="mt-1 text-sm text-muted">The first published photo is always visible. Choose additional photos' access. Additional photo originals require an unlock for this property. FREE properties include all their photos.</p>{error&&<Notice tone="error">{error}</Notice>}
    <div className="mt-3 grid gap-3 sm:grid-cols-2">{images.map((image,index)=><label key={image.id}><span className="label">Photo {index+1} ? {photoCategoryLabel(image.category??'OTHER')}</span><select className="field" disabled={Boolean(saving)||image.id===coverId} value={image.id===coverId?'FREE':values[image.id]??(image.free_visible==null?'DEFAULT':image.free_visible===1?'FREE':'PAID')} onChange={e=>void change(image.id,e.target.value)}><option value="DEFAULT">Use default preview rules</option><option value="FREE">Visible free</option><option value="PAID">Unlocked property only</option></select></label>)}</div>
  </section>;
}

function CreditAdjustment({member,busy,onClose,onSave}:{member:Member;busy:boolean;onClose:()=>void;onSave:(body:unknown)=>Promise<void>}){
 const [action,setAction]=useState('ADD');const [amount,setAmount]=useState('1');const [reason,setReason]=useState('');const [operationId,setOperationId]=useState(()=>crypto.randomUUID());const [error,setError]=useState('');
 const change=()=>{setOperationId(crypto.randomUUID());setError('')};
 const submit=async(event:FormEvent)=>{event.preventDefault();setError('');try{await onSave({operationId,action,amount:Number(amount),reason})}catch(error){setError(errorMessage(error))}};
 return <Modal title="Adjust customer credits" description={`${member.display_name} - ${member.email}`} onClose={onClose}>
 <form onSubmit={submit} className="grid gap-4">
 <p>Current balance: <strong>{member.available_credits??0} credits</strong></p>
 <label><span className="label">Credit action</span><select className="field" value={action} disabled={busy} onChange={e=>{change();setAction(e.target.value)}}><option value="ADD">Add credits</option><option value="REMOVE">Remove credits</option></select></label>
 <label><span className="label">Number of credits</span><input className="field" type="number" required min={1} max={1000} step={1} value={amount} disabled={busy} onChange={e=>{change();setAmount(e.target.value)}}/></label>
 <label><span className="label">Reason (optional)</span><textarea className="field" maxLength={500} value={reason} disabled={busy} onChange={e=>{change();setReason(e.target.value)}}/></label>
 <p className="help">Added credits do not expire. Removing credits only reduces the available balance; it does not lock properties already unlocked.</p>
 {error&&<Notice tone="error">{error}</Notice>}
 <div className="flex justify-end gap-3"><button type="button" className="btn btn-outline" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy}>{busy&&<span className="spinner"/>}{action==='ADD'?'Add credits':'Remove credits'}</button></div>
 </form></Modal>;
}

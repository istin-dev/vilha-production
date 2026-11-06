import { ArrowLeft, Bath, BedDouble, Building2, Bus, Calendar, CalendarCheck, Car, Check, CheckCircle2, Compass, DoorOpen, Gift, GitCompareArrows, Heart, Home, Hospital, Hourglass, Layers, LockKeyhole, MapPin, MessageCircle, PawPrint, Phone, Ruler, Send, Share2, ShoppingBag, Sofa, TrainFront, Users, Wallet, X } from 'lucide-react';
import { landRows } from '../lib/land';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { CreditBalance, dateTime } from '../components/CreditBalance';
import { Gallery } from '../components/Gallery';
import { ReportListing } from '../components/ReportListing';
import { ErrorState, Notice, PageLoader, TrustNotice } from '../components/ui';
import { api, ApiError, errorMessage } from '../lib/api';
import { AMENITIES, area, availableLabel, date, depositLabel, distanceLabel, facingLabel, floorLabel, money, moneyShort, NEARBY_PLACES, NOT_SPECIFIED, openSidesCountLabel, openSidesLabel, parkingLabel, petsLabel, propertyAgeLabel, purposeLabel, tenantLabel, typeLabel } from '../lib/format';
import { COMPARE_LIMIT, useShortlist } from '../lib/shortlist';
import { photoCategoryLabel } from '../lib/photoCategories';
import { useConfig, usePageMeta } from '../lib/hooks';
import type { Property } from '../types';

export function PropertyDetail() {
  const { slug = '' } = useParams();
  const { user, loading: authLoading, token, refreshAccess } = useAuth();
  const { freeProperties, paymentsEnabled } = useConfig();
  const { saved, toggleSaved, inCompare, toggleCompare, notify } = useShortlist();
  const navigate = useNavigate();
  const location = useLocation();
  const [property, setProperty] = useState<Property | null>(null);
  const [loadError, setLoadError] = useState<{ message: string; notFound: boolean } | null>(null);
  const [actionError, setActionError] = useState('');
  const [needsCredits, setNeedsCredits] = useState(false);
  const [justUnlocked,setJustUnlocked]=useState(false);
  const [busy, setBusy] = useState<'' | 'save' | 'enquire' | 'unlock'>('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);
  const unlockButton=useRef<HTMLButtonElement>(null);

  usePageMeta(
    property ? `${property.title} – ${moneyShort(property.priceMinor)}` : 'Property details',
    property ? `${typeLabel(property.propertyType)} ${purposeLabel(property.purpose).toLowerCase()} in ${property.locality}, ${property.district}. ${area(property.areaSqft, property.propertyType === 'Plot')}. Listed directly by the owner on Vilha.` : undefined,
  );

  const load = useCallback(async () => {
    if (authLoading) return;
    try {
      setLoadError(null);
      const data = await api<Property>(`/v1/properties/${encodeURIComponent(slug)}`, {}, await token());
      setProperty(data);
      if(!data.unlocked){setJustUnlocked(false);setSent(false);}
      if (!message||property?.slug!==data.slug) setMessage(`Hi, I'm interested in "${data.title}". Is it still available? I'd like to arrange a visit.`);
    } catch (error) {
      setLoadError({ message: errorMessage(error), notFound: error instanceof ApiError && error.status === 404 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, authLoading, user, token]);

  useEffect(()=>{setProperty(null);setJustUnlocked(false);setNeedsCredits(false);setActionError('');setSent(false);},[slug]);
  useEffect(() => { void load(); }, [load]);
  useEffect(()=>{const focus=()=>{void load();void refreshAccess()};window.addEventListener('focus',focus);return()=>window.removeEventListener('focus',focus)},[load,refreshAccess]);
  const requireLogin = () => navigate('/login', { state: { from: location.pathname } });

  if (loadError && !property) {
    return (
      <div className="container-x py-16">
        <div className="mx-auto max-w-xl rounded-3xl border border-line bg-white">
          <ErrorState title={loadError.notFound ? 'This property is no longer available' : 'Property could not load'} message={loadError.message} onRetry={loadError.notFound ? undefined : () => void load()} />
          <div className="flex justify-center gap-3 pb-10"><Link to="/properties" className="btn btn-primary">Browse properties</Link></div>
        </div>
      </div>
    );
  }
  if (!property) return <PageLoader label="Loading property…" />;

  const isLand = property.propertyType === 'Plot';
  const isRent = !isLand && property.purpose === 'RENT';
  // Before the wishlist loads, fall back to what the property page reported.
  const isSaved = saved.has(property.id) || (Boolean(property.isFavourite) && saved.size === 0);
  const comparing = inCompare(property.id);
  const compare = () => {
    if (!toggleCompare({ id: property.id, title: property.title })) notify(`You can compare up to ${COMPARE_LIMIT} properties. Remove one to add another.`);
  };
  const isSample = property.id.startsWith('sample-');
  const contactUnlocked = Boolean(user&&property.unlocked);
  const digits = (property.ownerPhone || '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
  const whatsappText = encodeURIComponent(isSample ? `Hi Vilha, I am testing contact access for the sample listing "${property.title}".` : `Hi, I saw your property "${property.title}" on Vilha. Is it still available?`);

  const toggleSave = async () => {
    if (!user) return requireLogin();
    setBusy('save');
    setActionError('');
    try {
      await toggleSaved(property.id, !isSaved);
      setProperty({ ...property, isFavourite: !isSaved });
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy('');
    }
  };

  const enquire = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return requireLogin();
    setBusy('enquire');
    setActionError('');
    try {
      await api(`/v1/properties/${property.id}/enquiries`, { method: 'POST', body: JSON.stringify({ message }) }, await token());
      setSent(true);
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy('');
    }
  };

  const unlock = async (): Promise<Property | null> => {
    if(!user){requireLogin();return null;}
    setBusy('unlock');setActionError('');setNeedsCredits(false);
    try {
      await api(`/v1/properties/${property.id}/unlock`,{method:'POST'},await token());
      const updated=await api<Property>(`/v1/properties/${encodeURIComponent(slug)}`,{},await token());
      setProperty(updated);setJustUnlocked(Boolean(updated.unlocked));await refreshAccess();return updated;
    }
    catch(error){if(error instanceof ApiError&&error.code==='INSUFFICIENT_CREDITS')setNeedsCredits(true);else setActionError(errorMessage(error));return null;}
    finally{setBusy('');}
  };

  const scrollToUnlock=()=>{
    const button=unlockButton.current;if(!button)return;
    button.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'center'});
    button.focus({preventScroll:true});
  };

  const share = async () => {
    const url = window.location.href;
    if (navigator.share) {
      await navigator.share({ title: property.title, url }).catch(() => undefined);
      return;
    }
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const facts = [
    { icon: Ruler, label: isLand ? 'Plot area' : 'Built-up area', value: area(property.areaSqft, isLand) },
    !isLand && property.bedrooms != null && { icon: BedDouble, label: 'Bedrooms', value: String(property.bedrooms) },
    !isLand && property.bathrooms != null && { icon: Bath, label: 'Bathrooms', value: String(property.bathrooms) },
    { icon: Home, label: 'Type', value: typeLabel(property.propertyType) },
    property.furnishing && { icon: Sofa, label: 'Furnishing', value: property.furnishing },
    // House-only details; unspecified values read "Not Specified".
    !isLand && { icon: Compass, label: 'House facing', value: facingLabel(property.facing) },
    !isLand && { icon: DoorOpen, label: 'Open sides', value: openSidesCountLabel(property.openSides) },
    !isLand && { icon: DoorOpen, label: 'Open positions', value: openSidesLabel(property.openSides) },
    !isLand && { icon: Hourglass, label: 'Property age', value: propertyAgeLabel(property.propertyAge) },
    !isLand && { icon: Layers, label: 'Floor', value: floorLabel(property.floorNumber) },
    !isLand && { icon: Car, label: 'Parking', value: parkingLabel(property.parking) },
    { icon: Calendar, label: 'Listed', value: date(property.createdAt) },
  ].filter(Boolean) as { icon: typeof Ruler; label: string; value: string }[];

  const rentalTerms = [
    { icon: Wallet, label: 'Security deposit', value: depositLabel(property.depositMinor) },
    { icon: CalendarCheck, label: 'Available', value: availableLabel(property.availableFrom) },
    { icon: Users, label: 'Preferred tenant', value: tenantLabel(property.tenantPreference) },
    { icon: PawPrint, label: 'Pets', value: petsLabel(property.petsAllowed) },
  ];
  const nearbyIcons: Record<string, typeof Ruler> = { BUS_STOP: Bus, BUS_DEPOT: Bus, RAILWAY_STATION: TrainFront, HOSPITAL: Hospital, SHOPPING_MALL: ShoppingBag };
  const nearby = NEARBY_PLACES.filter((n) => typeof property.nearby?.[n.value] === 'number');

  const contactCard = (
    <div className="rounded-[22px] border border-line bg-white p-6 shadow-[var(--shadow-card)]">
      <p className="text-sm font-semibold text-muted">{property.purpose === 'RENT' ? 'Monthly rent' : 'Asking price'}</p>
      <p className="mt-1 text-[2rem] font-extrabold tracking-tight text-ink">
        {money(property.priceMinor)}{property.purpose === 'RENT' && <span className="text-base font-semibold text-muted"> /month</span>}
      </p>
      {actionError && <Notice tone="error" className="mt-4">{actionError}</Notice>}
      {needsCredits&&<Notice tone="info" className="mt-4"><p className="font-semibold">You need more credits</p><p className="mt-1">{paymentsEnabled?'Top up your credits to unlock this property.':'Credit purchases will be available soon. You can still browse FREE properties.'}</p><Link to="/plans" className="link mt-2 inline-block">View credit packs</Link><Link to="/properties?free=true" className="link ml-3">Browse FREE properties</Link></Notice>}
      {justUnlocked&&<Notice tone="success" className="mt-4">You unlocked this property!</Notice>}

      {property.isOwner ? (
        <Notice tone="info" className="mt-5">This is your listing. <Link className="link" to={`/list-property?edit=${property.id}`}>Edit listing</Link></Notice>
      ) : !contactUnlocked ? (
        <div className="mt-5 rounded-2xl bg-canvas p-5">
          <p className="font-bold">Unlock this property</p>{property.adminLocked&&<p className="mt-2 text-sm text-muted">Access to this property was locked. Use the unlock button to access it again. Previously spent credits are not refunded.</p>}
          <p className="mt-2 text-sm text-muted">{property.isFree?'FREE: no credits needed. Sign in to contact the owner.':`Unlock this property for ${property.creditCost??1} ${(property.creditCost??1)===1?'credit':'credits'}. Read the full description, view additional photos and contact the owner after unlocking. Other properties unlock separately.`}</p>
          <button ref={unlockButton} id="unlock-property" type="button" className="btn btn-accent btn-block mt-4 scroll-mt-24" disabled={busy==='unlock'} onClick={unlock}>{busy==='unlock'?'Unlocking...':!user?'Sign in to unlock':property.isFree?'Unlock Property - FREE':`Unlock Property - ${property.creditCost??1} ${(property.creditCost??1)===1?'Credit':'Credits'}`}</button>
          <Link to="/plans" className="link mt-3 block text-center text-sm">View credit packs</Link>
          <div className="mt-4"><CreditBalance /></div>
        </div>
      ) : (
        <div className="mt-5">
          {property.isFree&&<p className="mb-3 text-sm font-semibold text-success">FREE property: no credits needed</p>}
          {!property.isFree&&property.previouslyUnlocked&&!justUnlocked&&<p className="mb-3 text-sm font-semibold text-success">You unlocked this property!</p>}
          {property.ownerName && <p className="text-sm text-muted">Listed by <strong className="text-ink">{property.ownerName}</strong></p>}
          <p className="mt-2 text-xs text-muted">The exact address stays private. Ask the owner to share viewing directions with you.</p>
          {digits ? (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <a className="btn btn-primary" href={`tel:+91${digits}`}><Phone />Call</a>
              <a className="btn btn-accent" href={`https://wa.me/91${digits}?text=${whatsappText}`} target="_blank" rel="noopener noreferrer"><MessageCircle />WhatsApp</a>
            </div>
          ) : <p className="mt-3 text-sm text-muted">The owner has not shared a phone number. Send an enquiry below.</p>}
          {sent ? (
            <Notice tone="success" className="mt-5">Enquiry sent. The owner can see it in their Vilha dashboard.</Notice>
          ) : (
            <form onSubmit={enquire} className="mt-5">
              <label className="label" htmlFor="enquiry">Message the owner</label>
              <textarea id="enquiry" className="field !min-h-24" value={message} onChange={(e) => setMessage(e.target.value)} minLength={10} maxLength={2000} required />
              <button className="btn btn-outline btn-block mt-3" disabled={busy === 'enquire' || message.trim().length < 10}>
                {busy === 'enquire' ? <span className="spinner" /> : <Send />}Send enquiry
              </button>
            </form>
          )}
        </div>
      )}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button type="button" className="btn btn-outline btn-sm" onClick={toggleSave} disabled={busy === 'save'} aria-pressed={isSaved}>
          <Heart className={isSaved ? 'text-danger' : ''} fill={isSaved ? 'currentColor' : 'none'} />{isSaved ? 'Saved' : 'Save'}
        </button>
        <button type="button" className="btn btn-outline btn-sm" onClick={share}><Share2 />{copied ? 'Link copied' : 'Share'}</button>
        <button type="button" className={`btn btn-sm col-span-2 ${comparing ? 'btn-primary' : 'btn-outline'}`} onClick={compare} aria-pressed={comparing}>
          {comparing ? <Check /> : <GitCompareArrows />}{comparing ? 'Added to compare' : 'Add to compare'}
        </button>
      </div>
      {!property.isOwner && <ReportListing propertyId={property.id} />}
    </div>
  );

  return (
    <div className="pb-28 lg:pb-16">
      <div className="container-x pt-5 sm:pt-8">
        {isSample && <p className="mb-5"><span className="badge">Sample listing</span></p>}
        <div className="mb-4 flex items-center justify-between gap-3">
          <button type="button" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/properties'))} className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink">
            <ArrowLeft className="size-4" />Back to results
          </button>
          <nav aria-label="Breadcrumb" className="hidden truncate text-sm text-muted sm:block">
            <Link to="/" className="hover:text-ink">Home</Link><span className="mx-2">/</span>
            <Link to={`/properties?type=${property.propertyType}`} className="hover:text-ink">{typeLabel(property.propertyType)}</Link><span className="mx-2">/</span>
            <span className="text-ink">{property.locality}</span>
          </nav>
        </div>
        <Gallery images={property.imageUrls} title={property.title} locked={Boolean(property.lockedPhotoCount)} />
        {Boolean(property.lockedPhotoCount) && <div className="mt-3 grid gap-3 sm:grid-cols-3">{property.photos?.filter(p=>p.locked).map(p=><button type="button" key={p.id} onClick={scrollToUnlock} disabled={busy==='unlock'} className="relative grid min-h-32 place-items-center overflow-hidden rounded-2xl bg-canvas p-5"><span className="absolute inset-0 bg-gradient-to-br from-slate-200 via-teal-100 to-slate-300 blur-xl" aria-hidden="true"/><span className="relative text-center text-sm font-semibold"><LockKeyhole className="mx-auto mb-2 size-5"/>{photoCategoryLabel(p.category)} - Locked photo<br/>Unlock property - {property.creditCost??1} credits</span></button>)}</div>}

        <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0">
            <div className="flex flex-wrap gap-2">
              <span className="badge badge-dark">{purposeLabel(property.purpose)}</span>
              <span className="badge badge-brand">{typeLabel(property.propertyType)}</span>
              {property.isFree && <span className="badge badge-success"><Gift />FREE</span>}
              <span className="badge"><CheckCircle2 className="text-success" />Reviewed listing</span>
            </div>
            <h1 className="mt-4 text-[1.75rem] font-extrabold leading-tight sm:text-4xl">{property.title}</h1>
            <p className="mt-3 flex items-center gap-2 text-[16px] text-muted"><MapPin className="size-5 shrink-0" />{property.locality}, {property.district} district</p>

            <dl className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {facts.map(({ icon: Icon, label, value }) => (
                <div key={label} className="rounded-2xl border border-line bg-white p-4">
                  <dt className="flex items-center gap-2 text-[13px] font-semibold text-muted"><Icon className="size-4" />{label}</dt>
                  <dd className="mt-1.5 font-bold text-ink">{value}</dd>
                </div>
              ))}
            </dl>

            <section className="mt-10">
              {isLand && <><h2 className="text-xl font-bold">Land details</h2><dl className="mb-10 mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">{landRows(property).map(([label,value])=><div key={label} className="rounded-2xl border border-line bg-white p-4"><dt className="text-[13px] font-semibold text-muted">{label}</dt><dd className="mt-1.5 font-bold text-ink">{value}</dd></div>)}</dl></>}
              <h2 className="text-xl font-bold">About this property</h2>
              {property.unlocked&&!property.descriptionLocked?<p className="mt-4 whitespace-pre-line text-[16px] leading-[1.8] text-muted">{property.description}</p>:<div className="mt-4 rounded-2xl border border-line bg-canvas p-5"><LockKeyhole className="mb-3 size-5 text-muted" aria-hidden="true"/><p className="text-sm text-muted">Unlock this property to read the full description, view additional photos and contact the owner.</p><button type="button" className="link mt-3 text-sm" onClick={scrollToUnlock}>View unlock options</button></div>}
            </section>

            {isRent && (
              <section className="mt-10">
                <h2 className="text-xl font-bold">Rental terms</h2>
                <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {rentalTerms.map(({ icon: Icon, label, value }) => (
                    <div key={label} className="rounded-2xl border border-line bg-white p-4">
                      <dt className="flex items-center gap-2 text-[13px] font-semibold text-muted"><Icon className="size-4" />{label}</dt>
                      <dd className={`mt-1.5 font-bold ${value === NOT_SPECIFIED ? 'text-subtle' : 'text-ink'}`}>{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            {!isLand && (
              <section className="mt-10">
                <h2 className="text-xl font-bold">Amenities</h2>
                {property.amenities?.length ? (
                  <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {AMENITIES.map((a) => {
                      const has = property.amenities!.includes(a.value);
                      return (
                        <li key={a.value} className={`flex items-center gap-2.5 rounded-xl border p-3.5 text-[15px] font-semibold ${has ? 'border-line bg-white text-ink' : 'border-dashed border-line text-subtle'}`}>
                          {has ? <CheckCircle2 className="size-5 shrink-0 text-success" /> : <X className="size-5 shrink-0" />}
                          {a.label}<span className="sr-only">{has ? ': available' : ': not available'}</span>
                        </li>
                      );
                    })}
                  </ul>
                ) : <p className="mt-3 text-muted">{NOT_SPECIFIED}. The owner has not listed amenities yet.</p>}
              </section>
            )}

            <section className="mt-10">
              <h2 className="text-xl font-bold">Nearby places</h2>
              {nearby.length ? (
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                  {nearby.map((n) => {
                    const Icon = nearbyIcons[n.value] ?? MapPin;
                    return (
                      <li key={n.value} className="flex items-center gap-3 rounded-xl bg-white p-3.5 text-[15px]">
                        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand-strong"><Icon className="size-4" /></span>
                        <span className="flex-1 font-medium text-ink">{n.label}</span>
                        <span className="font-bold text-ink">{distanceLabel(property.nearby![n.value])}</span>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="mt-3 text-muted">{NOT_SPECIFIED}. The owner has not added nearby places yet.</p>}
              {nearby.length > 0 && <p className="mt-3 text-sm text-muted">Approximate distances given by the owner.</p>}
            </section>

            <section className="mt-10">
              <h2 className="text-xl font-bold">Before you pay</h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {['Visit the property in person', 'Check title deed, patta and EC', 'Confirm the owner’s identity', 'Never pay a deposit before a visit'].map((tip) => (
                  <li key={tip} className="flex items-center gap-3 rounded-xl bg-white p-3.5 text-[15px] font-medium"><CheckCircle2 className="size-5 shrink-0 text-brand-strong" />{tip}</li>
                ))}
              </ul>
              <div className="mt-5"><TrustNotice compact /></div>
            </section>
          </div>

          <aside className="lg:sticky lg:top-[calc(var(--header-height)+20px)] lg:self-start" id="contact-owner">{contactCard}</aside>
        </div>
      </div>

      {/* Mobile action bar */}
      {!property.isOwner && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-lg font-extrabold">{moneyShort(property.priceMinor)}{property.purpose === 'RENT' && <span className="text-sm font-semibold text-muted"> /mo</span>}</p>
              <p className="truncate text-xs text-muted">{property.isFree?'FREE':property.unlocked?'Unlocked':`${property.creditCost??1} ${(property.creditCost??1)===1?'credit':'credits'} to unlock`}</p>
            </div>
            {!contactUnlocked ? (
              <button type="button" className="btn btn-accent" onClick={scrollToUnlock}>Unlock property</button>
            ) : digits ? (
              <div className="flex gap-2">
                <a className="btn btn-primary" href={`tel:+91${digits}`} aria-label="Call owner"><Phone /></a>
                <a className="btn btn-accent" href={`https://wa.me/91${digits}?text=${whatsappText}`} target="_blank" rel="noopener noreferrer"><MessageCircle />WhatsApp</a>
              </div>
            ) : (
              <a href="#contact-owner" className="btn btn-primary"><Building2 />Contact</a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

import { LandOptionalFields, LandRequiredFields, emptyLandForm, landFormFromRow, landFormPayload, landFormProblems, type LandForm } from '../components/LandFields';
import { landRows } from '../lib/land';
import { AlertTriangle, ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronLeft, ChevronRight, Home, ImagePlus, LandPlot, MapPin, Save, Star, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { PrivateImage } from '../components/PrivateImage';
import { ConfirmDialog, Modal, Notice, PageLoader, TrustNotice } from '../components/ui';
import { api, ApiError, errorMessage } from '../lib/api';
import { loadCashfree } from '../lib/checkout';
import { isDesktopBrowser, PayChoice } from '../components/PayChoice';
import { AMENITIES, area, availableLabel, depositLabel, distanceLabel, facingLabel, floorLabel, FURNISHING_OPTIONS, HOUSE_FACINGS, money, moneyShort, NEARBY_PLACES, NOT_SPECIFIED, OPEN_SIDES, openSidesCountLabel, openSidesLabel, PARKING_OPTIONS, parkingLabel, petsLabel, PROPERTY_AGES, propertyAgeLabel, SQFT_PER_ACRE, SQFT_PER_CENT, TENANT_PREFERENCES, tenantLabel, typeLabel } from '../lib/format';
import { useConfig, usePageMeta } from '../lib/hooks';
import { PHOTO_CATEGORIES, photoCategoryLabel } from '../lib/photoCategories';
import { checkPhoto, GOOD_PHOTO_SIDE, preparePhoto } from '../lib/photos';

type AreaUnit = 'sqft' | 'cents' | 'acres';
type Form = LandForm & {
  title: string; locality: string; purpose: 'SALE' | 'RENT'; propertyType: string; priceRupees: string;
  bedrooms: string; bathrooms: string; areaValue: string; areaUnit: AreaUnit; furnishing: string;
  facing: string; openSides: string[];
  /** House details. floor is '' or a number as text; amenities is a subset of AMENITIES. */
  propertyAge: string; floor: string; parking: string; amenities: string[];
  /** Rental terms (houses for rent). deposit is in rupees; pets is '', 'yes' or 'no'. */
  availableFrom: string; deposit: string; tenantPreference: string; pets: string;
  /** Distance in km, as typed, for each nearby place. */
  nearby: Record<string, string>;
  description: string; address: string; phone: string; latitude:string; longitude:string;
};
type PackStatus = { enabled: boolean; required: boolean; covered: boolean; remaining: number; planId?: string; feeMinor?: number };
type LocalPhoto = { key: string; file: File; preview: string; uploadedId?: string; lowResolution?: boolean; category:string };
type SavedPhoto = { id: string; status: string; width?: number | null; height?: number | null; category?:string };
type ListingDetail = {
  id: string; title: string; locality: string; purpose: 'SALE' | 'RENT'; property_type: string; price_minor: number;
  bedrooms: number | null; bathrooms: number | null; area_sqft: number; furnishing: string | null; facing: string | null; open_sides: string[] | null; description: string;
  property_age: string | null; floor_number: number | null; parking: string | null; amenities: string[] | null;
  available_from: string | null; deposit_minor: number | null; tenant_preference: string | null; pets_allowed: number | null; nearby: Record<string, number> | null;
  land_area_value?:number|null;land_area_unit?:string|null;
  private_address: string; private_latitude?:number|null; private_longitude?:number|null; owner_phone: string | null; state: string; rejection_reason: string | null; images: SavedPhoto[];
};

const emptyForm: Form = {
  ...emptyLandForm,
  title: '', locality: '', purpose: 'SALE', propertyType: 'House', priceRupees: '', bedrooms: '', bathrooms: '',
  areaValue: '', areaUnit: 'sqft', furnishing: '', facing: '', openSides: [],
  propertyAge: '', floor: '', parking: '', amenities: [], availableFrom: '', deposit: '', tenantPreference: '', pets: '', nearby: {},
  description: '', address: '', phone: '', latitude:'',longitude:'',
};
const houseOnlyReset = { propertyAge: '', floor: '', parking: '', amenities: [] as string[] };
const rentOnlyReset = { availableFrom: '', deposit: '', tenantPreference: '', pets: '' };
const validKm = (value: string) => value.trim() === '' || (Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 100);
// Vilha lists houses and land only. Land is for sale only.
const types = [
  { value: 'House', label: 'House', help: 'Independent house or villa', icon: Home },
  { value: 'Plot', label: 'Land', help: 'Residential plot or farm land', icon: LandPlot },
];
const steps = [
  { id: 'basics', label: 'Basics' },
  { id: 'details', label: 'Details' },
  { id: 'photos', label: 'Photos' },
  { id: 'review', label: 'Review' },
] as const;
type Step = (typeof steps)[number]['id'];
const unitFactor: Record<AreaUnit, number> = { sqft: 1, cents: SQFT_PER_CENT, acres: SQFT_PER_ACRE };

function storageGet(key: string) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}
function storageSet(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
}
function storageRemove(key: string) {
  try { localStorage.removeItem(key); } catch { /* storage unavailable */ }
}

export function ListingEditor() {
  const { user, profile, token, refresh } = useAuth();
  const config = useConfig();
  const [params] = useSearchParams();
  const editId = params.get('edit') || '';
  const navigate = useNavigate();
  const draftKey = `vilha-draft-${user?.uid || 'guest'}-${editId || 'new'}`;
  usePageMeta(editId ? 'Edit listing' : 'List your property', undefined, { noindex: true });

  const [step, setStep] = useState<Step>(params.get('step') === 'review' ? 'review' : 'basics');
  const [form, setForm] = useState<Form>(emptyForm);
  const [propertyId, setPropertyId] = useState('');
  const [listingState, setListingState] = useState('');
  const [rejection, setRejection] = useState('');
  const [coverChoice,setCoverChoice]=useState('');
  const [saved, setSaved] = useState<SavedPhoto[]>([]);
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const photosRef = useRef<LocalPhoto[]>([]);
  const [initialising, setInitialising] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [consent, setConsent] = useState(false);
  const [removePhoto, setRemovePhoto] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [localities, setLocalities] = useState<string[]>([]);
  const [packStatus, setPackStatus] = useState<PackStatus | null>(null);
  const [feeDue, setFeeDue] = useState(false);
  const [packChoice, setPackChoice] = useState<{ id: string; name: string; priceMinor: number } | null>(null);
  const [packBusy, setPackBusy] = useState('');
  const [packMessage, setPackMessage] = useState('');
  const [packOrder, setPackOrder] = useState('');
  const [submitAfterPayment, setSubmitAfterPayment] = useState(false);
  const handledReturn = useRef('');
  const returnOrder = params.get('cashfree_order_id') || '';

  useEffect(() => { photosRef.current = photos; }, [photos]);
  useEffect(() => () => photosRef.current.forEach((photo) => URL.revokeObjectURL(photo.preview)), []);
  useEffect(() => {
    api<{ localities: { locality: string }[] }>('/v1/localities').then((r) => setLocalities(r.localities.map((l) => l.locality))).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    const fromDetail = (detail: ListingDetail) => {
      setPropertyId(detail.id);
      setListingState(detail.state);
      setRejection(detail.rejection_reason || '');
      setSaved(detail.images);setCoverChoice('');
      const isPlot = detail.property_type === 'Plot';
      const useCents = false; // Legacy listings retain their exact stored square-foot area.
      setForm({
        ...landFormFromRow(detail),
        title: detail.title, locality: detail.locality, purpose: detail.purpose, propertyType: detail.property_type,
        priceRupees: String(detail.price_minor / 100), bedrooms: detail.bedrooms == null ? '' : String(detail.bedrooms),
        bathrooms: detail.bathrooms == null ? '' : String(detail.bathrooms),
        areaValue: isPlot&&detail.land_area_value!=null?String(detail.land_area_value):useCents ? String(+(detail.area_sqft / SQFT_PER_CENT).toFixed(2)) : String(detail.area_sqft),
        areaUnit: isPlot&&detail.land_area_unit?detail.land_area_unit.toLowerCase() as AreaUnit:useCents ? 'cents' : 'sqft', furnishing: detail.furnishing || '', facing: detail.facing || '', openSides: detail.open_sides || [], description: detail.description,
        propertyAge: detail.property_age || '', floor: detail.floor_number == null ? '' : String(detail.floor_number), parking: detail.parking || '', amenities: detail.amenities || [],
        availableFrom: detail.available_from || '', deposit: detail.deposit_minor == null ? '' : String(detail.deposit_minor / 100), tenantPreference: detail.tenant_preference || '',
        pets: detail.pets_allowed == null ? '' : detail.pets_allowed ? 'yes' : 'no',
        nearby: Object.fromEntries(Object.entries(detail.nearby || {}).map(([k, v]) => [k, String(v)])),
        address: detail.private_address,latitude:detail.private_latitude==null?'':String(detail.private_latitude),longitude:detail.private_longitude==null?'':String(detail.private_longitude), phone: detail.owner_phone || profile?.phone || '',
      });
    };
    void (async () => {
      try {
        if (editId) {
          const detail = await api<ListingDetail>(`/v1/workspace/listings/${editId}`, {}, await token());
          if (!alive) return;
          if (detail.state === 'ARCHIVED') throw new Error('This listing is archived. Ask the Vilha team to restore it, or create a new listing.');
          fromDetail(detail);
        } else {
          const draft = storageGet(draftKey);
          setForm({ ...emptyForm, ...draft?.form, phone: draft?.form?.phone || profile?.phone || '' });
          if (draft?.propertyId) {
            const detail = await api<ListingDetail>(`/v1/workspace/listings/${draft.propertyId}`, {}, await token()).catch(() => null);
            if (alive && detail && ['DRAFT', 'REJECTED'].includes(detail.state)) {
              setPropertyId(detail.id);
              setListingState(detail.state);
              setSaved(detail.images);
            }
          }
        }
      } catch (err) {
        if (alive) setError(errorMessage(err));
      } finally {
        if (alive) setInitialising(false);
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, editId]);

  const isLand = form.propertyType === 'Plot';
  const isRent = !isLand && form.purpose === 'RENT';
  const areaSqft = Math.round(Number(form.areaValue) * unitFactor[form.areaUnit]);
  const priceMinor = Math.round(Number(form.priceRupees) * 100);
  const totalPhotos = saved.length + photos.length;
  const canEditPhotosNow = !propertyId || ['DRAFT', 'REJECTED'].includes(listingState);

  const change = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((current) => {
      const next = { ...current, [key]: value };
      if (key === 'propertyType' && value === 'Plot') Object.assign(next, { bedrooms: '', bathrooms: '', furnishing: '', facing: '', openSides: [], purpose: 'SALE', ...houseOnlyReset, ...rentOnlyReset });
      if (key === 'purpose' && value === 'SALE') Object.assign(next, rentOnlyReset);
      if(key==='propertyType'&&value!=='Plot')Object.assign(next,emptyLandForm);
      if (key === 'propertyType' && value !== 'Plot' && current.areaUnit !== 'sqft') Object.assign(next, { areaUnit: 'sqft', areaValue: current.areaValue ? String(Math.round(Number(current.areaValue) * unitFactor[current.areaUnit])) : '' });
      return next;
    });
  };

  useEffect(()=>{setPhotos(current=>current.map(photo=>({...photo,category:isLand?'LAND':photo.category==='LAND'?'OTHER':photo.category})));},[isLand]);

  const problems = useMemo(() => {
    const list: { step: Step; text: string }[] = [];
    if (form.title.trim().length < 5) list.push({ step: 'details', text: 'Add a title of at least 5 characters' });
    if (form.locality.trim().length < 2) list.push({ step: 'details', text: 'Add the locality' });
    if (!(priceMinor >= 100)) list.push({ step: 'details', text: 'Enter a price of at least ₹1' });
    if(!Number.isFinite(areaSqft)||areaSqft<1||areaSqft>100000000)list.push({step:'details',text:'Enter an area between 1 and 100,000,000 sq.ft'});
    if(isLand)landFormProblems(form).forEach(text=>list.push({step:'details',text}));
    if((form.latitude.trim()&&!Number.isFinite(Number(form.latitude)))||(form.longitude.trim()&&!Number.isFinite(Number(form.longitude)))) list.push({step:'details',text:'Enter valid private coordinates'});
    if (form.address.trim().length < 5) list.push({ step: 'details', text: 'Add the full address (kept private)' });
    if (form.description.trim().length < 20) list.push({ step: 'details', text: 'Write a description of at least 20 characters' });
    if (!isLand && [form.bedrooms, form.bathrooms].some((v) => v !== '' && (!Number.isInteger(Number(v)) || Number(v) < 0 || Number(v) > 20))) list.push({ step: 'details', text: 'Bedrooms and bathrooms must be 0–20' });
    if (isRent && form.deposit.trim() !== '' && !(Number(form.deposit) >= 0)) list.push({ step: 'details', text: 'Enter the deposit as an amount in rupees' });
    if (Object.values(form.nearby).some((v) => !validKm(v))) list.push({ step: 'details', text: 'Nearby distances must be between 0 and 100 km' });
    return list;
  }, [form, priceMinor, areaSqft, isLand, isRent]);

  const payload = (submit: boolean) => ({
    title: form.title.trim(), description: form.description.trim(), locality: form.locality.trim(), purpose: form.purpose,
    propertyType: form.propertyType, priceMinor, areaSqft, address: form.address.trim(),latitude:form.latitude.trim()?Number(form.latitude):null,longitude:form.longitude.trim()?Number(form.longitude):null,
    bedrooms: isLand || form.bedrooms === '' ? null : Number(form.bedrooms),
    bathrooms: isLand || form.bathrooms === '' ? null : Number(form.bathrooms),
    ...(form.furnishing && !isLand ? { furnishing: form.furnishing } : {}),
    ...(isLand?{...landFormPayload(form),landAreaValue:Number(form.areaValue),landAreaUnit:form.areaUnit.toUpperCase()}:{}),
    // House facing and relative open sides remain separate from land directions.
    ...(!isLand ? { facing: form.facing || null, openSides: OPEN_SIDES.map((s) => s.value).filter((v) => form.openSides.includes(v)) } : {}),
    ...(!isLand ? { propertyAge: form.propertyAge || null, floorNumber: form.floor === '' ? null : Number(form.floor), parking: form.parking || null, amenities: AMENITIES.map((a) => a.value).filter((v) => form.amenities.includes(v)) } : {}),
    ...(isRent ? { availableFrom: form.availableFrom || null, depositMinor: form.deposit.trim() === '' ? null : Math.round(Number(form.deposit) * 100), tenantPreference: form.tenantPreference || null, petsAllowed: form.pets === '' ? null : form.pets === 'yes' } : {}),
    nearby: Object.fromEntries(NEARBY_PLACES.filter((n) => (form.nearby[n.value] ?? '').trim() !== '').map((n) => [n.value, Math.round(Number(form.nearby[n.value]) * 10) / 10])),
    submit,
  });

  const addPhotos = async (files: FileList | null, category='OTHER') => {
    if (!files?.length) return;
    setError('');
    setSuccess('');
    category=isLand?'LAND':category;
    const room = config.maxPropertyImages - totalPhotos;
    const candidates = Array.from(files).filter((file) => ['image/jpeg', 'image/png', 'image/webp'].includes(file.type));
    const problemsFound: string[] = [];
    if (candidates.length < files.length) problemsFound.push('Some files were skipped. Only JPEG, PNG and WebP photos are accepted.');
    const accepted: LocalPhoto[] = [];
    for (const file of candidates) {
      if (accepted.length >= room) {
        problemsFound.push(`Only ${Math.max(0, room)} more photo${room === 1 ? '' : 's'} can be added (limit ${config.maxPropertyImages}).`);
        break;
      }
      try {
        const check = await checkPhoto(file);
        accepted.push({ key: crypto.randomUUID(), file, preview: URL.createObjectURL(file), lowResolution: check.lowResolution, category });
      } catch (err) {
        problemsFound.push(errorMessage(err));
      }
    }
    if (problemsFound.length) setError(problemsFound.join(' '));
    if (accepted.some((p) => p.lowResolution)) setSuccess(`Some photos are smaller than ${GOOD_PHOTO_SIDE} pixels and may look less sharp. For best results use the original camera photos.`);
    setPhotos((current) => [...current, ...accepted]);
  };

  const save = async (submit: boolean) => {
    setError('');
    setSuccess('');
    storageSet(draftKey, { form, propertyId });
    if (problems.length) {
      if (submit) {
        setError(`Please complete: ${problems.map((p) => p.text.toLowerCase()).join('; ')}.`);
        setStep(problems[0]!.step);
      } else {
        setSuccess('Progress saved on this device. Complete the details to save the listing to your account.');
      }
      return;
    }
    if (submit && !/^[6-9]\d{9}$/.test(form.phone)) {
      setError('Enter a valid 10-digit mobile number so buyers can contact you.');
      setStep('review');
      return;
    }
    setBusy(true);
    try {
      const t = await token();
      setProgress('Saving listing…');
      await api('/v1/me/owner', { method: 'POST' }, t);
      if (/^[6-9]\d{9}$/.test(form.phone) && form.phone !== profile?.phone) await api('/v1/me/profile', { method: 'PATCH', body: JSON.stringify({ phone: form.phone }) }, t);
      let id = propertyId;
      if (id) {
        await api(`/v1/owner/properties/${id}`, { method: 'PUT', body: JSON.stringify(payload(false)) }, t);
      } else {
        id = (await api<{ id: string }>('/v1/owner/properties', { method: 'POST', body: JSON.stringify(payload(false)) }, t)).id;
        setPropertyId(id);
      }
      setListingState('DRAFT');
      storageSet(draftKey, { form, propertyId: id });

      const uploadedIds=new Map(photosRef.current.filter(photo=>photo.uploadedId).map(photo=>[photo.key,photo.uploadedId!]));
      const pending = photosRef.current.filter((photo) => !photo.uploadedId);
      for (let i = 0; i < pending.length; i++) {
        const photo = pending[i]!;
        setProgress(`Uploading photo ${i + 1} of ${pending.length}…`);
        const blob = await preparePhoto(photo.file, config.maxUploadBytes);
        const uploaded = await api<{ id: string }>(`/v1/owner/properties/${id}/images?category=${encodeURIComponent(photo.category)}`, { method: 'POST', headers: { 'content-type': blob.type }, body: blob }, await token());
        uploadedIds.set(photo.key,uploaded.id);
        setPhotos((current) => current.map((p) => (p.key === photo.key ? { ...p, uploadedId: uploaded.id } : p)));
      }
      const detail = await api<ListingDetail>(`/v1/workspace/listings/${id}`, {}, await token());
      const coverId=coverChoice.startsWith('saved:')?coverChoice.slice(6):coverChoice.startsWith('new:')?uploadedIds.get(coverChoice.slice(4)):undefined;
      if(coverId&&detail.images.some(photo=>photo.id===coverId)&&detail.images[0]?.id!==coverId){
        const ordered=[coverId,...detail.images.filter(photo=>photo.id!==coverId).map(photo=>photo.id)];
        await api(`/v1/owner/properties/${id}/images/order`,{method:'PATCH',body:JSON.stringify({imageIds:ordered})},await token());
        detail.images=ordered.map(imageId=>detail.images.find(photo=>photo.id===imageId)!);
      }
      setSaved(detail.images);setCoverChoice('');
      setPhotos((current) => {
        current.forEach((p) => URL.revokeObjectURL(p.preview));
        return [];
      });

      if (submit) {
        setProgress('Submitting for review…');
        await api(`/v1/owner/properties/${id}`, { method: 'PUT', body: JSON.stringify(payload(true)) }, await token());
        storageRemove(draftKey);
        await refresh();
        setSubmitted(true);
        return;
      }
      await refresh();
      setSuccess('Draft saved to your account. You can finish it later from My listings.');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'OWNER_PACK_REQUIRED') { setFeeDue(true); return; }
      setError(errorMessage(err));
    } finally {
      setBusy(false);
      setProgress('');
    }
  };

  // Checkout closing is not proof of payment: only the server's confirmed status submits the listing.
  const confirmPack = async (orderId: string) => {
    setPackBusy('checking');
    setPackMessage('');
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt) await new Promise((resolve) => window.setTimeout(resolve, 5000));
        const result = await api<{ status: string; active: boolean }>(`/v1/payments/${encodeURIComponent(orderId)}/status`, { signal: AbortSignal.timeout(12000) }, await token());
        if (result.active) {
          setPackOrder('');
          setPackChoice(null);
          setStep('review');
          setSubmitAfterPayment(true);
          return;
        }
        if (result.status === 'FAILED' || result.status === 'REFUNDED') {
          setPackOrder('');
          setPackMessage('This payment did not complete. You can try again. If you were debited, contact support.');
          return;
        }
      }
      setPackMessage('Payment is not confirmed yet. If money was debited, do not pay again: tap Check payment in a moment. If you cancelled, you can pay again when ready.');
    } catch {
      setPackMessage('We could not confirm this payment right now. If money was debited, do not pay again: tap Check payment in a moment.');
    } finally {
      setPackBusy('');
    }
  };

  const payFee = async (plan: { id: string; name: string; priceMinor: number }, choiceMade = false) => {
    if (!choiceMade && isDesktopBrowser()) { setPackChoice(plan); return; }
    setPackBusy(plan.id);
    setPackMessage('');
    try {
      const order = await api<{ orderId: string; paymentSessionId: string; mode: 'sandbox' | 'production' }>('/v1/payments/order', { method: 'POST', body: JSON.stringify({ planId: plan.id, propertyId }) }, await token());
      setPackOrder(order.orderId);
      await loadCashfree();
      if (!window.Cashfree) throw new Error('Secure checkout is unavailable.');
      const redirectTarget = window.matchMedia('(min-width: 768px)').matches ? '_self' : '_modal';
      // The hosted page returns to ?edit=<id>; the listing is safe on the server, so drop the new-listing copy.
      if (redirectTarget === '_self' && !editId) storageRemove(draftKey);
      const result = await window.Cashfree({ mode: order.mode }).checkout({ paymentSessionId: order.paymentSessionId, redirectTarget });
      if (redirectTarget === '_self' && !result?.paymentDetails) {
        if (result?.error) throw new Error(result.error.message || 'Checkout could not open. Please try again.');
        return;
      }
      if (result?.error || !result?.paymentDetails) { setPackMessage('Checkout closed. If you paid, tap Check payment.'); return; }
      await confirmPack(order.orderId);
    } catch (err) {
      setPackMessage(errorMessage(err));
    } finally {
      setPackBusy((current) => (current === plan.id ? '' : current));
    }
  };

  // Runs after the draft is saved, so the listing id is current.
  useEffect(() => {
    if (!feeDue || busy || !propertyId) return;
    setFeeDue(false);
    void (async () => {
      try {
        const status = await api<PackStatus>(`/v1/me/owner-pack?propertyId=${encodeURIComponent(propertyId)}`, { cache: 'no-store' }, await token());
        setPackStatus(status);
        if (!status.planId || !status.feeMinor || !config.paymentsEnabled || config.paymentProvider !== 'CASHFREE') {
          setError('Your listing is saved as a draft, but online payment is not available right now. Please try again later or contact Vilha support.');
          return;
        }
        await payFee({ id: status.planId, name: 'Listing fee', priceMinor: status.feeMinor });
      } catch (err) {
        setError(errorMessage(err));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feeDue, busy, propertyId]);

  useEffect(() => {
    if (step !== 'review' || !user) return;
    let alive = true;
    void (async () => {
      try {
        const status = await api<PackStatus>(`/v1/me/owner-pack${propertyId ? `?propertyId=${encodeURIComponent(propertyId)}` : ''}`, { cache: 'no-store' }, await token());
        if (alive) setPackStatus(status);
      } catch {
        if (alive) setPackStatus(null);
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, user?.uid, propertyId, packOrder]);

  // Back from the hosted payment page. The URL only triggers a server status check.
  useEffect(() => {
    if (!returnOrder || !user || initialising || handledReturn.current === returnOrder) return;
    handledReturn.current = returnOrder;
    setStep('review');
    setConsent(true);
    setPackOrder(returnOrder);
    navigate(editId ? `/list-property?edit=${encodeURIComponent(editId)}` : '/list-property', { replace: true });
    void confirmPack(returnOrder);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returnOrder, user, initialising]);

  useEffect(() => {
    if (!submitAfterPayment || initialising || busy) return;
    setSubmitAfterPayment(false);
    setConsent(true);
    if (problems.length === 0 && /^[6-9]\d{9}$/.test(form.phone)) void save(true);
    else setSuccess('Payment received. Complete the details below and tap Submit for review. You will not be charged again.');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitAfterPayment, initialising, busy]);

  const deleteSaved = async (imageId: string) => {
    setError('');
    try {
      const t = await token();
      if (!['DRAFT', 'REJECTED'].includes(listingState)) {
        await api(`/v1/owner/properties/${propertyId}`, { method: 'PUT', body: JSON.stringify(payload(false)) }, t);
        setListingState('DRAFT');
      }
      await api(`/v1/workspace/listings/${propertyId}/images/${imageId}`, { method: 'DELETE' }, t);
      setSaved((current) => current.filter((photo) => photo.id !== imageId));if(coverChoice===`saved:${imageId}`)setCoverChoice('');
      setSuccess('Photo removed.');
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const moveSaved = async (index: number, delta: number) => {
    const next = [...saved];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target]!, next[index]!];
    const previous = saved;
    setSaved(next);
    try {
      await api(`/v1/owner/properties/${propertyId}/images/order`, { method: 'PATCH', body: JSON.stringify({ imageIds: next.map((p) => p.id) }) }, await token());
    } catch (err) {
      setSaved(previous);
      setError(errorMessage(err));
    }
  };

  if (initialising) return <PageLoader label="Loading your listing…" />;

  const stepIndex = steps.findIndex((s) => s.id === step);
  const selectedSaved=coverChoice.startsWith('saved:')?saved.find(photo=>photo.id===coverChoice.slice(6)):coverChoice?'':saved[0];
  const selectedNew=coverChoice.startsWith('new:')?photos.find(photo=>photo.key===coverChoice.slice(4)):!saved.length?photos[0]:undefined;
  const cover = selectedSaved ? <PrivateImage id={selectedSaved.id} /> : selectedNew ? <img src={selectedNew.preview} alt="" className="size-full object-cover" /> : null;

  const preview = (
    <div className="overflow-hidden rounded-[18px] border border-line bg-white">
      <div className="relative aspect-[4/3] bg-gradient-to-br from-[#eef1f7] to-[#e3f2f1]">
        {cover ?? <div className="grid size-full place-items-center text-sm font-semibold text-subtle"><span className="flex flex-col items-center gap-2"><ImagePlus className="size-8" />Cover photo</span></div>}
        <span className="badge badge-glass absolute left-3 top-3">{form.purpose === 'RENT' ? 'For rent' : 'For sale'}</span>
      </div>
      <div className="p-5">
        <p className="text-xl font-extrabold">{priceMinor >= 100 ? moneyShort(priceMinor) : '₹ —'}{form.purpose === 'RENT' && <span className="text-sm font-semibold text-muted"> / month</span>}</p>
        <p className="mt-1 font-bold">{form.title || 'Your property title'}</p>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-muted"><MapPin className="size-4" />{form.locality || 'Locality'}, {config.district}</p>
        <p className="mt-3 border-t border-line pt-3 text-sm font-semibold text-muted">{typeLabel(form.propertyType)} · {areaSqft >= 1 ? area(areaSqft, isLand) : 'Area'}</p>
      </div>
    </div>
  );

  return (
    <div className="container-x py-6 lg:py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link to="/dashboard?tab=listings" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink"><ArrowLeft className="size-4" />My listings</Link>
        {listingState && <span className="text-sm text-muted">Status: <strong className="text-ink">{({ DRAFT: 'Draft', PENDING_REVIEW: 'In review', APPROVED: 'Published', REJECTED: 'Needs changes' } as Record<string, string>)[listingState] ?? listingState}</strong></span>}
      </div>
      <p className="eyebrow">{editId ? 'Edit listing' : 'New listing'}</p>
      <h1 className="mt-2 text-2xl font-extrabold sm:text-3xl">{editId ? 'Update your property' : 'List your property'}</h1>
      <p className="mt-1.5 text-muted">{config.ownerPackEnabled ? `Listing fee: ${money(config.ownerListingFeeMinor ?? 0)}, paid when you submit.` : config.ownerListingLimitEnabled ? `Free for up to ${config.ownerFreeQuota} active listings.` : 'Listing is free — add as many houses and plots as you like.'} Every listing is reviewed before it goes live.</p>
      {profile?.listingRestricted && <Notice tone="error" className="mt-6">Listing properties has been turned off for your account by the Vilha team. <Link to="/contact" className="link">Contact support</Link></Notice>}

      {rejection && listingState === 'REJECTED' && <Notice tone="warning" className="mt-6"><strong>Changes requested:</strong> {rejection}</Notice>}
      {(listingState === 'APPROVED' || listingState === 'PENDING_REVIEW') && (
        <Notice tone="info" className="mt-6">Saving changes moves this listing back to <strong>draft</strong>{listingState === 'APPROVED' ? ' and removes it from public search' : ''} until you submit it for review again.</Notice>
      )}

      <ol className="mt-8 grid grid-cols-4 gap-2" aria-label="Steps">
        {steps.map((s, i) => (
          <li key={s.id}>
            <button type="button" disabled={busy} onClick={() => setStep(s.id)} aria-current={step === s.id ? 'step' : undefined} className="group w-full text-left">
              <span className={`block h-1.5 rounded-full ${i <= stepIndex ? 'bg-ink' : 'bg-line'}`} />
              <span className={`mt-2 flex items-center gap-1.5 text-xs font-bold sm:text-sm ${i === stepIndex ? 'text-ink' : 'text-muted'}`}>
                <span className={`hidden size-5 place-items-center rounded-full text-[11px] sm:grid ${i < stepIndex ? 'bg-ink text-white' : 'bg-line text-ink'}`}>{i < stepIndex ? <Check className="size-3" /> : i + 1}</span>
                {s.label}
              </span>
            </button>
          </li>
        ))}
      </ol>

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          {error && <Notice tone="error" className="mb-5" onDismiss={() => setError('')}>{error}</Notice>}
          {success && <Notice tone="success" className="mb-5" onDismiss={() => setSuccess('')}>{success}</Notice>}

          <section className="panel">
            {step === 'basics' && (
              <>
                <h2 className="text-lg font-bold">What kind of property is it?</h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {types.map(({ value, label, help, icon: Icon }) => (
                    <button key={value} type="button" disabled={busy} aria-pressed={form.propertyType === value} onClick={() => change('propertyType', value)}
                      className="flex items-center gap-4 rounded-2xl border-2 border-line bg-white p-4 text-left transition-colors hover:border-[#c9cdda] aria-pressed:border-ink aria-pressed:bg-canvas">
                      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-strong"><Icon className="size-5" /></span>
                      <span className="flex-1"><span className="block font-bold">{label}</span><span className="text-sm text-muted">{help}</span></span>
                      {form.propertyType === value && <CheckCircle2 className="size-5 text-ink" />}
                    </button>
                  ))}
                </div>
                <h2 className="mt-8 text-lg font-bold">{isLand ? 'Selling your land' : 'Do you want to sell or rent it out?'}</h2>
                {isLand ? (
                  <p className="mt-4 rounded-2xl border border-line bg-canvas p-4 text-[15px] text-muted"><strong className="text-ink">Land is listed for sale.</strong> Vilha does not offer land for rent.</p>
                ) : (
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    {([['SALE', 'Sell', 'Find a buyer'], ['RENT', 'Rent out', 'Find a tenant']] as const).map(([value, label, help]) => (
                      <button key={value} type="button" disabled={busy} aria-pressed={form.purpose === value} onClick={() => change('purpose', value)}
                        className="rounded-2xl border-2 border-line bg-white p-4 text-left hover:border-[#c9cdda] aria-pressed:border-ink aria-pressed:bg-canvas">
                        <span className="block font-bold">{label}</span><span className="text-sm text-muted">{help}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}

            {step === 'details' && (
              <div className="grid gap-5 sm:grid-cols-2">
                <label className="sm:col-span-2">
                  <span className="label">Listing title *</span>
                  <input className="field" maxLength={120} value={form.title} onChange={(e) => change('title', e.target.value)} placeholder={isLand ? 'e.g. 5 cent residential plot near Gingee Road' : 'e.g. 2 BHK independent house near new bus stand'} />
                </label>
                <label>
                  <span className="label">Locality *</span>
                  <input className="field" list="editor-localities" maxLength={100} value={form.locality} onChange={(e) => change('locality', e.target.value)} placeholder="Area or village" />
                  <datalist id="editor-localities">{localities.map((l) => <option key={l} value={l} />)}</datalist>
                  <span className="help">District: {config.district}</span>
                </label>
                <label>
                  <span className="label">{form.purpose === 'RENT' ? 'Monthly rent (₹) *' : 'Expected price (₹) *'}</span>
                  <input className="field" type="number" inputMode="numeric" min={1} value={form.priceRupees} onChange={(e) => change('priceRupees', e.target.value)} placeholder="Amount in rupees" />
                  <span className="help">{priceMinor >= 100 ? `${money(priceMinor)} (${moneyShort(priceMinor)})` : 'Enter the full amount, e.g. 4500000 for ₹45 lakh'}</span>
                </label>
                <fieldset className="sm:col-span-2">
                  <legend className="label">{isLand ? 'Land area *' : 'Built-up area *'}</legend>
                  <div className="flex gap-2">
                    <input className="field" type="number" inputMode="decimal" min={0} step="any" aria-label="Area" value={form.areaValue} onChange={(e) => change('areaValue', e.target.value)} />
                    <select className="field !w-36" aria-label="Area unit" value={form.areaUnit} onChange={(e) => change('areaUnit', e.target.value as AreaUnit)}>
                      <option value="sqft">sq.ft</option>
                      {isLand && <option value="cents">cents</option>}
                      {isLand && <option value="acres">acres</option>}
                    </select>
                  </div>
                  <span className="help">{areaSqft >= 1 ? `Saved as ${area(areaSqft, isLand)}` : isLand ? '1 cent = 435.6 sq.ft · 1 acre = 100 cents' : 'Total built-up area in square feet'}</span>
                </fieldset>
                {isLand&&<LandRequiredFields form={form} onChange={(key,value)=>setForm(current=>({...current,[key]:value}))}/>}
                {isLand&&<LandOptionalFields form={form} onChange={(key,value)=>setForm(current=>({...current,[key]:value}))}/>}
                {!isLand && (
                  <>
                    <label>
                      <span className="label">Bedrooms</span>
                      <select className="field" value={form.bedrooms} onChange={(e) => change('bedrooms', e.target.value)}>
                        <option value="">Not applicable</option>
                        {Array.from({ length: 11 }, (_, i) => <option key={i} value={i}>{i === 10 ? '10+' : i}</option>)}
                      </select>
                    </label>
                    <label>
                      <span className="label">Bathrooms</span>
                      <select className="field" value={form.bathrooms} onChange={(e) => change('bathrooms', e.target.value)}>
                        <option value="">Not applicable</option>
                        {Array.from({ length: 11 }, (_, i) => <option key={i} value={i}>{i === 10 ? '10+' : i}</option>)}
                      </select>
                    </label>
                    <label className="sm:col-span-2">
                      <span className="label">Furnishing</span>
                      <select className="field" value={form.furnishing} onChange={(e) => change('furnishing', e.target.value)}>
                        <option value="">Not specified</option>
                        {FURNISHING_OPTIONS.map((o) => <option key={o}>{o}</option>)}
                      </select>
                    </label>
                    <label>
                      <span className="label">House facing</span>
                      <select className="field" value={form.facing} onChange={(e) => change('facing', e.target.value)}>
                        <option value="">Not specified</option>
                        {HOUSE_FACINGS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                      </select>
                      <span className="help">The direction the main entrance faces.</span>
                    </label>
                    <fieldset>
                      <legend className="label">Open sides</legend>
                      <div className="grid grid-cols-2 gap-2">
                        {OPEN_SIDES.map((side) => {
                          const checked = form.openSides.includes(side.value);
                          return (
                            <label key={side.value} className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${checked ? 'border-ink bg-canvas text-ink' : 'border-line text-muted hover:border-[#c9cdda]'}`}>
                              <input type="checkbox" className="checkbox !mt-0" checked={checked} onChange={(e) => change('openSides', e.target.checked ? [...form.openSides, side.value] : form.openSides.filter((v) => v !== side.value))} />
                              {side.label}
                            </label>
                          );
                        })}
                      </div>
                      <span className="help" aria-live="polite">Open sides: <strong className="text-ink">{openSidesCountLabel(form.openSides)}</strong>{form.openSides.length > 0 && <> ({openSidesLabel(form.openSides)})</>}</span>
                    </fieldset>
                    <label>
                      <span className="label">Property age</span>
                      <select className="field" value={form.propertyAge} onChange={(e) => change('propertyAge', e.target.value)}>
                        <option value="">Not specified</option>
                        {PROPERTY_AGES.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
                      </select>
                    </label>
                    <label>
                      <span className="label">Floor</span>
                      <select className="field" value={form.floor} onChange={(e) => change('floor', e.target.value)}>
                        <option value="">Not specified</option>
                        {Array.from({ length: 11 }, (_, i) => <option key={i} value={i}>{floorLabel(i)}</option>)}
                      </select>
                      <span className="help">The floor this house or portion is on.</span>
                    </label>
                    <label>
                      <span className="label">Parking</span>
                      <select className="field" value={form.parking} onChange={(e) => change('parking', e.target.value)}>
                        <option value="">Not specified</option>
                        {PARKING_OPTIONS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                      </select>
                    </label>
                    <fieldset className="sm:col-span-2">
                      <legend className="label">Amenities</legend>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {AMENITIES.map((a) => {
                          const checked = form.amenities.includes(a.value);
                          return (
                            <label key={a.value} className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${checked ? 'border-ink bg-canvas text-ink' : 'border-line text-muted hover:border-[#c9cdda]'}`}>
                              <input type="checkbox" className="checkbox !mt-0" checked={checked} onChange={(e) => change('amenities', e.target.checked ? [...form.amenities, a.value] : form.amenities.filter((v) => v !== a.value))} />
                              {a.label}
                            </label>
                          );
                        })}
                      </div>
                      <span className="help">Tick what the property has.</span>
                    </fieldset>
                  </>
                )}
                {isRent && (
                  <>
                    <h3 className="border-t border-line pt-5 text-base font-bold sm:col-span-2">Rental terms</h3>
                    <label>
                      <span className="label">Security deposit (₹)</span>
                      <input className="field" type="number" inputMode="numeric" min={0} value={form.deposit} onChange={(e) => change('deposit', e.target.value)} placeholder="e.g. 50000" />
                      <span className="help">{form.deposit.trim() !== '' && Number(form.deposit) >= 0 ? depositLabel(Math.round(Number(form.deposit) * 100)) : 'Enter 0 if there is no deposit'}</span>
                    </label>
                    <label>
                      <span className="label">Available from</span>
                      <input className="field" type="date" value={form.availableFrom} onChange={(e) => change('availableFrom', e.target.value)} />
                      <span className="help">{form.availableFrom ? availableLabel(form.availableFrom) : 'The date a tenant can move in'}</span>
                    </label>
                    <label>
                      <span className="label">Preferred tenant</span>
                      <select className="field" value={form.tenantPreference} onChange={(e) => change('tenantPreference', e.target.value)}>
                        <option value="">Not specified</option>
                        {TENANT_PREFERENCES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                      </select>
                    </label>
                    <label>
                      <span className="label">Pets allowed</span>
                      <select className="field" value={form.pets} onChange={(e) => change('pets', e.target.value)}>
                        <option value="">Not specified</option>
                        <option value="yes">Yes</option>
                        <option value="no">No</option>
                      </select>
                    </label>
                  </>
                )}
                <fieldset className="border-t border-line pt-5 sm:col-span-2">
                  <legend className="sr-only">Nearby places</legend>
                  <h3 className="text-base font-bold" aria-hidden="true">Nearby places</h3>
                  <p className="help !mt-1">Approximate distance in km. Leave blank if you are not sure.</p>
                  <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {NEARBY_PLACES.map((n) => (
                      <label key={n.value}>
                        <span className="label">{n.label}</span>
                        <span className="relative block">
                          <input className="field !pr-10" type="number" inputMode="decimal" min={0} max={100} step="0.1" value={form.nearby[n.value] ?? ''} onChange={(e) => change('nearby', { ...form.nearby, [n.value]: e.target.value })} placeholder="e.g. 1.5" aria-describedby={`km-${n.value}`} />
                          <span id={`km-${n.value}`} className="pointer-events-none absolute inset-y-0 right-3 grid place-items-center text-sm font-semibold text-muted">km</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <label className="sm:col-span-2">
                  <span className="label">Full address *</span>
                  <input className="field" maxLength={500} value={form.address} onChange={(e) => change('address', e.target.value)} placeholder="Door number, street, landmark" /><span className="help">Private to you and administrators. Share directions with a seeker yourself after contact access; Vilha never reveals the full address automatically.</span>
                  <span className="help">Private — only the Vilha review team sees it. Buyers see the locality.</span>
                </label>
                <div className="grid grid-cols-2 gap-3"><label><span className="label">Latitude (private, optional)</span><input className="field" type="number" step="any" min={-90} max={90} value={form.latitude} onChange={e=>change('latitude',e.target.value)}/></label><label><span className="label">Longitude (private, optional)</span><input className="field" type="number" step="any" min={-180} max={180} value={form.longitude} onChange={e=>change('longitude',e.target.value)}/></label></div>
                <label className="sm:col-span-2">
                  <span className="label">Description *</span>
                  <textarea className="field !min-h-40" maxLength={5000} value={form.description} onChange={(e) => change('description', e.target.value)}
                    placeholder={isLand ? 'Dimensions, facing, road width, approvals (DTCP etc.), water source, nearby landmarks…' : 'Layout, water and power supply, nearby schools and landmarks…'} />
                  <span className="help">{form.description.trim().length} / 5000 characters (minimum 20)</span>
                </label>
              </div>
            )}

            {step === 'photos' && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold">Photos</h2>
                  <span className="badge">{totalPhotos} / {config.maxPropertyImages}</span>
                </div>
                <p className="mt-1 text-sm text-muted">Good photos get more enquiries. The first photo is the cover. Photos stay private until your listing is approved.</p>
                <p className="mt-3 text-sm text-muted">Keep house numbers, contact numbers, exact directions and personal documents out of public photos and descriptions.</p>
                <div className="mt-5 grid gap-3 sm:grid-cols-2">{(isLand?([['LAND','Land photos']] as const):PHOTO_CATEGORIES).map(([category,label])=><label key={category} className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed border-line bg-canvas p-5 ${busy||totalPhotos>=config.maxPropertyImages?'pointer-events-none opacity-50':''}`} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void addPhotos(e.dataTransfer.files,category)}}><ImagePlus className="size-6 shrink-0"/><span><span className="block font-semibold">{label}</span><span className="text-xs text-muted">Tap or drop photos</span></span><input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" multiple disabled={busy||totalPhotos>=config.maxPropertyImages} onChange={e=>{const input=e.target;void addPhotos(input.files,category).finally(()=>{input.value=''})}}/></label>)}</div>

                {!canEditPhotosNow && saved.length > 0 && <p className="mt-4 text-sm text-muted">To reorder photos, save this listing as a draft first.</p>}

                {totalPhotos > 0 && (
                  <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {saved.map((photo, index) => (
                      <li key={photo.id} className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-line bg-canvas">
                        <PrivateImage id={photo.id} alt={`Saved photo ${index + 1}`} />
                        {!isLand&&<select aria-label={`Category for saved photo ${index+1}`} className="absolute inset-x-2 top-10 max-w-full rounded bg-white/95 p-1 text-xs" disabled={!canEditPhotosNow||busy} value={photo.category??'OTHER'} onChange={async e=>{const category=e.target.value;try{await api(`/v1/workspace/listings/${propertyId}/images/${photo.id}/category`,{method:'PATCH',body:JSON.stringify({category})},await token());setSaved(rows=>rows.map(p=>p.id===photo.id?{...p,category}:p))}catch(err){setError(errorMessage(err))}}}>{PHOTO_CATEGORIES.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>}
                        {(coverChoice?coverChoice===`saved:${photo.id}`:index===0)&&<span className="badge badge-dark absolute left-2 top-2"><Star />Cover</span>}
                        {(coverChoice?coverChoice!==`saved:${photo.id}`:index!==0)&&<button type="button" className="absolute left-2 top-2 rounded-lg bg-white/90 p-1 text-xs font-semibold" disabled={busy} onClick={()=>setCoverChoice(`saved:${photo.id}`)} aria-label={`Make saved photo ${index+1} cover`}><Star className="inline size-3"/>Make cover</button>}
                        {photo.width && photo.height && Math.max(photo.width, photo.height) < GOOD_PHOTO_SIDE && <span className="badge badge-warning absolute right-2 top-2"><AlertTriangle />Low resolution</span>}
                        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/60 p-2">
                          <span className="flex gap-1">
                            <button type="button" className="grid size-8 place-items-center rounded-lg bg-white/90 disabled:opacity-40" aria-label="Move earlier" disabled={!canEditPhotosNow || index === 0 || busy} onClick={() => moveSaved(index, -1)}><ChevronLeft className="size-4" /></button>
                            <button type="button" className="grid size-8 place-items-center rounded-lg bg-white/90 disabled:opacity-40" aria-label="Move later" disabled={!canEditPhotosNow || index === saved.length - 1 || busy} onClick={() => moveSaved(index, 1)}><ChevronRight className="size-4" /></button>
                          </span>
                          <button type="button" className="grid size-8 place-items-center rounded-lg bg-white/90 text-danger" aria-label="Remove photo" disabled={busy} onClick={() => setRemovePhoto(photo.id)}><Trash2 className="size-4" /></button>
                        </div>
                      </li>
                    ))}
                    {photos.map((photo, index) => (
                      <li key={photo.key} className="relative aspect-[4/3] overflow-hidden rounded-xl border border-line bg-canvas">
                        <img src={photo.preview} alt={photo.file.name} className="size-full object-cover" />{!isLand&&<span className="badge badge-glass absolute left-2 top-10">{photoCategoryLabel(photo.category)}</span>}
                        {(coverChoice?coverChoice===`new:${photo.key}`:saved.length===0&&index===0) && <span className="badge badge-dark absolute left-2 top-2"><Star />Cover</span>}
                        <span className="badge badge-glass absolute bottom-2 left-2">{photo.uploadedId ? 'Uploaded' : 'Not uploaded yet'}</span>
                        {photo.lowResolution && <span className="badge badge-warning absolute bottom-2 right-2"><AlertTriangle />Low resolution</span>}
                        <div className="absolute right-2 top-2 flex gap-1">
                          {(coverChoice?coverChoice!==`new:${photo.key}`:saved.length>0||index>0) && !busy && (
                            <button type="button" className="grid size-8 place-items-center rounded-lg bg-white/90" aria-label="Make cover photo" onClick={() => setCoverChoice(`new:${photo.key}`)}><Star className="size-4" /></button>
                          )}
                          {!photo.uploadedId && !busy && (
                            <button type="button" className="grid size-8 place-items-center rounded-lg bg-white/90 text-danger" aria-label={`Remove ${photo.file.name}`} onClick={() => { if(coverChoice===`new:${photo.key}`)setCoverChoice('');URL.revokeObjectURL(photo.preview); setPhotos((cur) => cur.filter((p) => p.key !== photo.key)); }}><Trash2 className="size-4" /></button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                {photos.some((p) => !p.uploadedId) && <p className="mt-4 text-sm font-semibold text-brand-strong">New photos upload when you save the draft or submit.</p>}
              </>
            )}

            {step === 'review' && (
              <>
                <h2 className="text-lg font-bold">Review and submit</h2>
                {problems.length > 0 ? (
                  <Notice tone="warning" className="mt-4">
                    <strong>A few things are still needed:</strong>
                    <ul className="mt-2 list-disc space-y-1 pl-5">{problems.map((p) => <li key={p.text}><button type="button" className="underline" onClick={() => setStep(p.step)}>{p.text}</button></li>)}</ul>
                  </Notice>
                ) : <Notice tone="success" className="mt-4">All required details are complete.</Notice>}
                <dl className="mt-5 grid gap-x-6 gap-y-4 rounded-2xl bg-canvas p-5 text-sm sm:grid-cols-2">
                  {[
                    ['Type', `${typeLabel(form.propertyType)} · ${form.purpose === 'RENT' ? 'For rent' : 'For sale'}`],
                    ['Price', priceMinor >= 100 ? money(priceMinor) : '—'],
                    ['Area', areaSqft >= 1 ? area(areaSqft, isLand) : '—'],
                    ['Locality', form.locality || '—'],
                    ...(!isLand ? [['Bedrooms / bathrooms', `${form.bedrooms || '—'} / ${form.bathrooms || '—'}`], ['Furnishing', form.furnishing || '—'], ['House facing', facingLabel(form.facing)], ['Open sides', form.openSides.length ? `${form.openSides.length} (${openSidesLabel(form.openSides)})` : openSidesLabel([])],
                      ['Property age', propertyAgeLabel(form.propertyAge)], ['Floor', floorLabel(form.floor === '' ? null : Number(form.floor))], ['Parking', parkingLabel(form.parking)],
                      ['Amenities', AMENITIES.filter((a) => form.amenities.includes(a.value)).map((a) => a.label).join(', ') || NOT_SPECIFIED]] : []),
                    ...(isRent ? [['Security deposit', depositLabel(form.deposit.trim() === '' ? null : Math.round(Number(form.deposit) * 100))], ['Available', availableLabel(form.availableFrom)],
                      ['Preferred tenant', tenantLabel(form.tenantPreference)], ['Pets', petsLabel(form.pets === '' ? null : form.pets === 'yes')]] : []),
                    ['Nearby places', NEARBY_PLACES.filter((n) => (form.nearby[n.value] ?? '').trim() !== '').map((n) => `${n.label} ${distanceLabel(Number(form.nearby[n.value]))}`).join(', ') || NOT_SPECIFIED],
                    ...(isLand ? landRows(landFormPayload(form)) : []),
                    ['Photos', String(totalPhotos)],
                    ['Private address', form.address || '—'],
                  ].map(([label, value]) => <div key={label}><dt className="font-semibold text-muted">{label}</dt><dd className="mt-0.5 font-semibold text-ink">{value}</dd></div>)}
                </dl>
                <label className="mt-6 block max-w-sm">
                  <span className="label">Your mobile / WhatsApp number *</span>
                  <span className="flex">
                    <span className="grid place-items-center rounded-l-xl border border-r-0 border-[#d5d8e3] bg-canvas px-3 text-sm font-semibold text-muted">+91</span>
                    <input className="field !rounded-l-none" inputMode="numeric" maxLength={10} value={form.phone} onChange={(e) => change('phone', e.target.value.replace(/\D/g, ''))} placeholder="10-digit number" />
                  </span>
                  <span className="help">Shown to people who can view this property in full.</span>
                </label>
                {packStatus?.enabled && (
                  <Notice tone={packStatus.required ? 'info' : 'success'} className="mt-5">
                    {packStatus.covered ? 'No payment is needed for this listing.' : packStatus.remaining > 0 ? `You have already paid for ${packStatus.remaining} listing${packStatus.remaining === 1 ? '' : 's'}. Submitting this one uses 1.` : `Listing fee: ${money(packStatus.feeMinor ?? 0)}, taxes included. Pay now and your listing goes to the Vilha team for review. If we ask for changes, you can fix it and submit again without paying again.`}
                  </Notice>
                )}
                {(packOrder || packMessage) && (
                  <Notice tone="warning" className="mt-5">
                    {packBusy === 'checking' ? <span className="flex items-center gap-2"><span className="spinner" />Checking your payment…</span> : packMessage}
                    {packOrder && packBusy !== 'checking' && <button type="button" className="btn btn-outline btn-sm mt-3 block" onClick={() => void confirmPack(packOrder)}>Check payment</button>}
                  </Notice>
                )}
                <label className="mt-6 flex gap-3 rounded-2xl border border-line p-4 text-sm leading-relaxed text-muted">
                  <input type="checkbox" className="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                  <span>I confirm I own this property or am authorised to advertise it, and that the details and photos are accurate. I agree to the <Link to="/terms" className="link">Terms of use</Link>.</span>
                </label>
                <div className="mt-5"><TrustNotice compact /></div>
              </>
            )}

            <div className="mt-8 flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
              <button type="button" className="btn btn-outline" disabled={busy} onClick={() => save(false)}>{busy && !progress.startsWith('Submitting') ? <span className="spinner" /> : <Save />}{busy ? progress : 'Save draft'}</button>
              <div className="flex gap-2">
                {stepIndex > 0 && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setStep(steps[stepIndex - 1]!.id)}><ArrowLeft />Back</button>}
                {stepIndex < steps.length - 1 ? (
                  <button type="button" className="btn btn-primary flex-1 sm:flex-none" disabled={busy} onClick={() => setStep(steps[stepIndex + 1]!.id)}>Continue<ArrowRight /></button>
                ) : (
                  <button type="button" className="btn btn-accent flex-1 sm:flex-none" disabled={busy || Boolean(packBusy) || !consent || problems.length > 0} onClick={() => save(true)}>{packBusy ? <span className="spinner" /> : <CheckCircle2 />}{packStatus?.required ? `Pay ${money(packStatus.feeMinor ?? 0)} & submit` : 'Submit for review'}</button>
                )}
              </div>
            </div>
          </section>
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-[calc(var(--header-height)+20px)] space-y-4">
            <p className="text-sm font-bold text-muted">Live preview</p>
            {preview}
            <div className="rounded-2xl border border-line bg-white p-5 text-sm text-muted">
              <p className="font-bold text-ink">Tips for a faster approval</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                <li>Use your own, recent photos</li>
                <li>State the real price and area</li>
                <li>Mention approvals and road access</li>
              </ul>
            </div>
          </div>
        </aside>
      </div>

      {submitted && (
        <Modal
          title={editId ? 'Changes submitted!' : 'Your listing is submitted! 🎉'}
          description="Thank you. Here is what happens next."
          onClose={() => navigate('/dashboard?tab=listings', { replace: true })}
          footer={(
            <>
              {!editId && <button type="button" className="btn btn-ghost" onClick={() => window.location.assign('/list-property')}>List another property</button>}
              <button type="button" className="btn btn-primary" onClick={() => navigate('/dashboard?tab=listings', { replace: true })}>Go to My listings</button>
            </>
          )}
        >
          <ol className="space-y-3">
            {[
              ['We review it', 'The Vilha team checks your details and photos, usually within 1–2 working days.'],
              ['Track the status', 'See “In review”, “Published” or “Needs changes” in Dashboard → My listings.'],
              ['Buyers contact you', `Once published, interested buyers and tenants call or WhatsApp you${form.phone ? ` on +91 ${form.phone}` : ''}.`],
            ].map(([title, text], index) => (
              <li key={title} className="flex gap-3 rounded-xl bg-canvas p-3.5">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-strong text-sm font-bold text-white">{index + 1}</span>
                <span><span className="block font-bold text-ink">{title}</span><span className="text-sm text-muted">{text}</span></span>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm text-muted">If we need changes, you’ll see a note on the listing. Fix it and tap Submit again.</p>
        </Modal>
      )}
      {packChoice && <PayChoice plan={packChoice} email={profile?.email ?? user?.email} listingLink={`${window.location.origin}/list-property?edit=${encodeURIComponent(propertyId)}&step=review`} onClose={() => setPackChoice(null)} onCard={() => { const plan = packChoice; setPackChoice(null); void payFee(plan, true); }} />}
      {removePhoto && (
        <ConfirmDialog title="Remove this photo?" description="The photo will be deleted from this listing." confirmLabel="Remove photo" onClose={() => setRemovePhoto(null)} onConfirm={() => deleteSaved(removePhoto)} />
      )}
    </div>
  );
}

import { LAND_TYPES, ROAD_ACCESS, LAND_DIRECTIONS, BOUNDARIES, APPROVALS, UTILITIES, LAND_FILTER_KEYS, optionLabel } from '../lib/land';
import { Eye, Gift, MapPin, SearchX, SlidersHorizontal, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PropertyCard } from '../components/PropertyCard';
import { CardSkeletonGrid, EmptyState, ErrorState, Modal, Pagination, TrustNotice } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { AMENITIES, budgetSteps, date, FURNISHING_OPTIONS, moneyShort, searchModes } from '../lib/format';
import { useConfig, useDebounced, usePageMeta, useStickyScrollPanel } from '../lib/hooks';
import type { SearchResult } from '../types';
import { useAuth } from '../AuthContext';

const LAND_FILTERS = [['landType','Land type',LAND_TYPES],['roadAccess','Road access',ROAD_ACCESS],['landFacing','Land facing',LAND_DIRECTIONS],['boundary','Boundary / fencing',BOUNDARIES],['approval','Approval status',APPROVALS],['electricity','Electricity',UTILITIES],['water','Water',UTILITIES]] as const;
const PAGE_SIZE = 12;
// Filters that only make sense for houses, and for houses for rent.
const HOUSE_FILTERS = ['bedrooms', 'furnishing', 'parking', 'amenities'];
const RENT_FILTERS = ['tenant', 'pets', 'maxDeposit', 'availableBy'];
const depositSteps = [10000, 25000, 50000, 100000, 200000];
const parkingFilters = [['', 'Any'], ['BIKE', 'Bike'], ['CAR', 'Car']] as const;
const tenantFilters = [['', 'Anyone'], ['FAMILY', 'Family'], ['BACHELORS', 'Bachelors']] as const;

function currentMode(params: URLSearchParams) {
  return searchModes.find((m) => m.purpose === params.get('purpose') && m.type === params.get('type'));
}

function titleFor(params: URLSearchParams, district: string) {
  const where = params.get('locality') ? `in ${params.get('locality')}` : `in ${district}`;
  if (params.get('free') === 'true') return 'Free-to-view properties';
  const mode = currentMode(params);
  if (mode) return `${mode.short} ${where}`;
  if (params.get('type') === 'Plot') return `Land ${where}`;
  if (params.get('purpose') === 'RENT') return `Houses for rent ${where}`;
  return `Houses and land ${where}`;
}

export function SearchPage() {
  const { district, freeProperties } = useConfig();
  const { access, accessLoading, token } = useAuth();
  const unlimited = false;
  const [params, setParams] = useSearchParams();
  const [result, setResult] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [drawer, setDrawer] = useState(false);
  const [locality, setLocality] = useState(params.get('locality') || '');
  const [localities, setLocalities] = useState<string[]>([]);
  const debouncedLocality = useDebounced(locality, 400);
  const resultsRef = useRef<HTMLDivElement>(null);
  const filterPanelRef = useRef<HTMLDivElement>(null);
  useStickyScrollPanel(filterPanelRef);
  const page = Math.max(1, Number(params.get('page')) || 1);
  const heading = titleFor(params, district);
  usePageMeta(heading, `${heading}. Browse owner-listed houses and land on Vilha with photos, prices and direct owner contact.`);

  const update = useCallback((changes: Record<string, string | null>) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      if (next.get('type') === 'Plot') {
        HOUSE_FILTERS.forEach((key) => next.delete(key));
        if (next.get('purpose') === 'RENT') next.set('purpose', 'SALE');
      }
      if(next.get('type')!=='Plot')LAND_FILTER_KEYS.forEach(key=>next.delete(key));
      if (next.get('purpose') !== 'RENT' || next.get('type') === 'Plot') RENT_FILTERS.forEach((key) => next.delete(key));
      if (!('page' in changes)) next.delete('page');
      return next;
    }, { replace: true });
  }, [setParams]);

  useEffect(() => { setLocality(params.get('locality') || ''); }, [params]);
  // Drop filters that do not apply (e.g. a shared link with house filters on a land search).
  useEffect(() => {
    const isLand = params.get('type') === 'Plot';
    const stale = [...(isLand ? HOUSE_FILTERS : LAND_FILTER_KEYS), ...(isLand || params.get('purpose') !== 'RENT' ? RENT_FILTERS : [])].filter((key) => params.has(key));
    if (stale.length) update(Object.fromEntries(stale.map((key) => [key, null])));
  }, [params, update]);
  useEffect(() => {
    if ((params.get('locality') || '') !== debouncedLocality.trim()) update({ locality: debouncedLocality.trim() || null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedLocality]);

  useEffect(() => {
    api<{ localities: { locality: string }[] }>('/v1/localities').then((r) => setLocalities(r.localities.map((l) => l.locality))).catch(() => undefined);
  }, []);

  const query = new URLSearchParams(params);
  query.set('limit', String(PAGE_SIZE));
  const queryKey = query.toString();
  const load = useCallback(() => {
    let alive = true;
    setLoading(true);
    setError('');
    token().then(t=>api<SearchResult>(`/v1/properties?${queryKey}`,{},t))
      .then((value) => { if (alive) setResult(value); })
      .catch((err) => { if (alive) setError(errorMessage(err)); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [queryKey,token]);
  useEffect(load, [load]);

  const goToPage = (value: number) => {
    update({ page: value > 1 ? String(value) : null });
    resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const chips = activeChips(params);
  const clearAll = () => setParams({}, { replace: true });
  const filters = <Filters params={params} update={update} locality={locality} setLocality={setLocality} localities={localities} district={district} freeProperties={freeProperties} unlimited={unlimited} />;
  const quick = [
    { label: 'All', purpose: null, type: null, free: null },
    ...searchModes.map((m) => ({ label: m.short, purpose: m.purpose, type: m.type, free: null })),
    ...(unlimited ? [] : [{ label: 'Free to view', purpose: null, type: null, free: 'true' }]),
  ];

  return (
    <div className="pb-16">
      <section className="border-b border-line bg-white">
        <div className="container-x py-8 sm:py-10">
          <nav aria-label="Breadcrumb" className="text-sm text-muted">
            <Link to="/" className="hover:text-ink">Home</Link><span className="mx-2" aria-hidden="true">/</span><span className="text-ink">Properties</span>
          </nav>
          <h1 className="mt-3 text-[1.75rem] font-extrabold sm:text-4xl">{heading}</h1>
          <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Quick categories">
            {quick.map((item) => {
              const active = (params.get('purpose') || null) === item.purpose && (params.get('type') || null) === item.type && (params.get('free') || null) === item.free;
              return (
                <button key={item.label} type="button" aria-pressed={active} onClick={() => update({ purpose: item.purpose, type: item.type, free: item.free, minPrice: null, maxPrice: null })}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-muted hover:border-ink hover:text-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white">
                  {item.free && <Gift className="size-4" aria-hidden="true" />}{item.label}
                </button>
              );
            })}
            <Link to="/dashboard?tab=unlocked" className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-muted hover:border-ink hover:text-ink"><Eye className="size-4" aria-hidden="true"/>Unlocked properties</Link>
          </div>
        </div>
      </section>

      <div className="container-x mt-8 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="hidden lg:block" aria-label="Filters">
          {/* The filters scroll on their own when taller than the screen, without moving the results. */}
          <div ref={filterPanelRef} className="filter-panel sticky top-[calc(var(--header-height)+20px)] max-h-[calc(100dvh-var(--header-height)-40px)] overflow-y-auto rounded-[18px] border border-line bg-white p-5">{filters}</div>
        </aside>

        <div ref={resultsRef} className="min-w-0 scroll-mt-24">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[15px] text-muted" role="status" aria-live="polite">
              {loading ? 'Searching…' : result ? <><strong className="text-ink">{result.total.toLocaleString('en-IN')}</strong> {result.total === 1 ? 'property' : 'properties'} found</> : ''}
            </p>
            <div className="flex items-center gap-2">
              <button type="button" className="btn btn-outline btn-sm lg:hidden" onClick={() => setDrawer(true)}>
                <SlidersHorizontal />Filters{chips.length > 0 && <span className="rounded-full bg-ink px-1.5 text-xs text-white">{chips.length}</span>}
              </button>
              <label className="flex items-center gap-2 text-sm">
                <span className="hidden text-muted sm:inline">Sort</span>
                <select className="field !min-h-9 !py-1.5 !text-sm" value={params.get('sort') || 'newest'} onChange={(e) => update({ sort: e.target.value === 'newest' ? null : e.target.value })}>
                  <option value="newest">Newest first</option>
                  <option value="price_asc">Price: low to high</option>
                  <option value="price_desc">Price: high to low</option>
                  <option value="area_desc">Largest area</option>
                </select>
              </label>
            </div>
          </div>

          {chips.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {chips.map((chip) => (
                <button key={chip.key} type="button" onClick={() => update(Object.fromEntries(chip.keys.map((k) => [k, null])))} className="badge badge-brand h-8 hover:bg-[#cdeee9]" aria-label={`Remove filter ${chip.label}`}>
                  {chip.label}<X />
                </button>
              ))}
              <button type="button" className="text-sm font-semibold text-muted underline-offset-2 hover:text-ink hover:underline" onClick={clearAll}>Clear all</button>
            </div>
          )}

          <div className="mt-6">
            {loading && !result && <CardSkeletonGrid />}
            {error && <div className="rounded-3xl border border-line bg-white"><ErrorState message={error} onRetry={load} title="Properties could not load" /></div>}
            {!error && result && (result.items.length ? (
              <div className={`grid gap-5 transition-opacity sm:grid-cols-2 xl:grid-cols-3 ${loading ? 'opacity-50' : ''}`}>
                {result.items.map((property) => <PropertyCard key={property.id} property={property} />)}
              </div>
            ) : (
              <div className="rounded-3xl border border-dashed border-line bg-white">
                <EmptyState icon={SearchX} title="No properties match your search" action={chips.length ? <button type="button" className="btn btn-primary" onClick={clearAll}>Clear all filters</button> : <Link to="/list-property" className="btn btn-primary">List a property</Link>}>
                  {chips.length ? 'Try a higher budget, remove a filter or search a nearby area.' : `There are no published properties yet in ${district}. New listings appear here as soon as they are approved.`}
                </EmptyState>
              </div>
            ))}
            {result && <Pagination page={page} total={result.total} pageSize={PAGE_SIZE} onPage={goToPage} />}
          </div>
          <div className="mt-10"><TrustNotice /></div>
        </div>
      </div>

      {drawer && (
        <Modal variant="drawer" title="Filters" onClose={() => setDrawer(false)} footer={(
          <>
            <button type="button" className="btn btn-ghost" onClick={clearAll}>Clear all</button>
            <button type="button" className="btn btn-primary" onClick={() => setDrawer(false)}>Show {result?.total ?? ''} results</button>
          </>
        )}>{filters}</Modal>
      )}
    </div>
  );
}

type FiltersProps = {
  params: URLSearchParams;
  update: (changes: Record<string, string | null>) => void;
  locality: string;
  setLocality: (value: string) => void;
  localities: string[];
  district: string;
  freeProperties: number;
  unlimited: boolean;
};

function Filters({ params, update, locality, setLocality, localities, district, freeProperties, unlimited }: FiltersProps) {
  const mode = currentMode(params);
  const purpose = params.get('purpose') === 'RENT' ? 'RENT' : 'SALE';
  const isLand = params.get('type') === 'Plot';
  return (
    <div className="space-y-6">
      <fieldset>
        <legend className="label">Looking for</legend>
        <div className="mt-1 grid gap-2" role="radiogroup" aria-label="Looking for">
          {[{ id: 'any', label: 'Houses and land', purpose: null, type: null }, ...searchModes.map((m) => ({ id: m.id, label: m.short, purpose: m.purpose, type: m.type }))].map((option) => {
            const checked = option.id === 'any' ? !mode && !params.get('purpose') && !params.get('type') : mode?.id === option.id;
            return (
              <button key={option.id} type="button" role="radio" aria-checked={checked} onClick={() => update({ purpose: option.purpose, type: option.type, minPrice: null, maxPrice: null })}
                className="flex items-center gap-3 rounded-xl border border-line px-3.5 py-2.5 text-left text-sm font-semibold text-muted hover:border-[#c6cad9] aria-checked:border-ink aria-checked:text-ink">
                <span className={`grid size-4 place-items-center rounded-full border-2 ${checked ? 'border-ink' : 'border-[#c6cad9]'}`}>{checked && <span className="size-2 rounded-full bg-ink" />}</span>
                {option.label}
              </button>
            );
          })}
        </div>
      </fieldset>
      <label className="block">
        <span className="label">Area / locality</span>
        <span className="field-icon block">
          <MapPin aria-hidden="true" />
          <input className="field" list="search-localities" value={locality} onChange={(e) => setLocality(e.target.value)} placeholder={`Anywhere in ${district}`} autoComplete="off" />
        </span>
        <datalist id="search-localities">{localities.map((item) => <option key={item} value={item} />)}</datalist>
      </label>
      <fieldset>
        <legend className="label">{purpose === 'RENT' ? 'Monthly rent' : 'Budget'}</legend>
        <div className="grid grid-cols-2 gap-2">
          <select className="field" aria-label="Minimum price" value={params.get('minPrice') || ''} onChange={(e) => update({ minPrice: e.target.value || null })}>
            <option value="">No min</option>
            {budgetSteps[purpose].map((value) => <option key={value} value={value}>{moneyShort(value * 100)}</option>)}
          </select>
          <select className="field" aria-label="Maximum price" value={params.get('maxPrice') || ''} onChange={(e) => update({ maxPrice: e.target.value || null })}>
            <option value="">No max</option>
            {budgetSteps[purpose].map((value) => <option key={value} value={value}>{moneyShort(value * 100)}</option>)}
          </select>
        </div>
      </fieldset>
      {isLand && <fieldset className="space-y-4"><legend className="label">Land details</legend>
        {LAND_FILTERS.map(([key,label,options])=><label key={key} className="block"><span className="label">{label}</span><select className="field" aria-label={label} value={params.get(key)||''} onChange={e=>update({[key]:e.target.value||null})}><option value="">Any</option>{options.map(([value,text])=><option key={value} value={value}>{text}</option>)}</select></label>)}
        <label className="block"><span className="label">Minimum road width (ft)</span><input className="field" type="number" min="0" max="1000" step="any" defaultValue={params.get('minRoadWidth')||''} key={params.get('minRoadWidth')} onBlur={e=>update({minRoadWidth:e.target.value||null})}/></label>
        <label className="block"><span className="label">Minimum open sides</span><select className="field" value={params.get('minOpenSides')||''} onChange={e=>update({minOpenSides:e.target.value||null})}><option value="">Any</option>{[1,2,3,4].map(n=><option key={n} value={n}>{n}+</option>)}</select></label>
      </fieldset>}
      {!isLand && (
        <fieldset>
          <legend className="label">Bedrooms</legend>
          <div className="grid grid-cols-5 gap-1.5">
            {['', '1', '2', '3', '4'].map((value) => (
              <button key={value} type="button" aria-pressed={(params.get('bedrooms') || '') === value} onClick={() => update({ bedrooms: value || null })}
                className="rounded-lg border border-line py-2 text-sm font-semibold text-muted aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white">{value ? `${value}+` : 'Any'}</button>
            ))}
          </div>
        </fieldset>
      )}
      {!isLand && (
        <>
          <label className="block">
            <span className="label">Furnishing</span>
            <select className="field" value={params.get('furnishing') || ''} onChange={(e) => update({ furnishing: e.target.value || null })}>
              <option value="">Any</option>
              {FURNISHING_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </label>
          <fieldset>
            <legend className="label">Parking</legend>
            <div className="grid grid-cols-3 gap-1.5">
              {parkingFilters.map(([value, label]) => (
                <button key={label} type="button" aria-pressed={(params.get('parking') || '') === value} onClick={() => update({ parking: value || null })}
                  className="rounded-lg border border-line py-2 text-sm font-semibold text-muted aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white">{label}</button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="label">Amenities</legend>
            <div className="grid grid-cols-2 gap-2">
              {AMENITIES.map((a) => {
                const selected = (params.get('amenities') || '').split(',').filter(Boolean);
                const checked = selected.includes(a.value);
                return (
                  <label key={a.value} className="flex cursor-pointer items-center gap-2 rounded-lg border border-line px-2.5 py-2 text-sm font-semibold text-muted has-[:checked]:border-ink has-[:checked]:text-ink">
                    <input type="checkbox" className="checkbox !mt-0" checked={checked} onChange={(e) => update({ amenities: (e.target.checked ? [...selected, a.value] : selected.filter((v) => v !== a.value)).join(',') || null })} />
                    {a.label}
                  </label>
                );
              })}
            </div>
          </fieldset>
        </>
      )}
      {!isLand && purpose === 'RENT' && (
        <>
          <fieldset>
            <legend className="label">Preferred tenant</legend>
            <div className="grid grid-cols-3 gap-1.5">
              {tenantFilters.map(([value, label]) => (
                <button key={label} type="button" aria-pressed={(params.get('tenant') || '') === value} onClick={() => update({ tenant: value || null })}
                  className="rounded-lg border border-line py-2 text-sm font-semibold text-muted aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white">{label}</button>
              ))}
            </div>
          </fieldset>
          <label className="block">
            <span className="label">Maximum deposit</span>
            <select className="field" value={params.get('maxDeposit') || ''} onChange={(e) => update({ maxDeposit: e.target.value || null })}>
              <option value="">Any deposit</option>
              {depositSteps.map((value) => <option key={value} value={value}>Up to {moneyShort(value * 100)}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="label">Move in by</span>
            <input className="field" type="date" value={params.get('availableBy') || ''} onChange={(e) => update({ availableBy: e.target.value || null })} />
            <span className="help">Shows houses available on or before this date.</span>
          </label>
          <label className="flex gap-3 rounded-xl border border-line p-3.5">
            <input type="checkbox" className="checkbox" checked={params.get('pets') === 'true'} onChange={(e) => update({ pets: e.target.checked ? 'true' : null })} />
            <span className="text-sm font-semibold text-ink">Pets allowed</span>
          </label>
        </>
      )}
      <fieldset>
        <legend className="label">Area (sq.ft)</legend>
        <div className="grid grid-cols-2 gap-2">
          <input className="field" type="number" inputMode="numeric" min={0} aria-label="Minimum area in square feet" placeholder="Min" defaultValue={params.get('minArea') || ''} key={`min-${params.get('minArea')}`} onBlur={(e) => update({ minArea: e.target.value || null })} />
          <input className="field" type="number" inputMode="numeric" min={0} aria-label="Maximum area in square feet" placeholder="Max" defaultValue={params.get('maxArea') || ''} key={`max-${params.get('maxArea')}`} onBlur={(e) => update({ maxArea: e.target.value || null })} />
        </div>
        <span className="help">1 cent = 435.6 sq.ft · 1 acre = 43,560 sq.ft</span>
      </fieldset>
      {!unlimited && <label className="flex gap-3 rounded-xl border border-line p-3.5">
        <input type="checkbox" className="checkbox" checked={params.get('free') === 'true'} onChange={(e) => update({ free: e.target.checked ? 'true' : null })} />
        <span><span className="block text-sm font-semibold text-ink">FREE properties only</span><span className="help !mt-0.5">{freeProperties} properties available without spending credits.</span></span>
      </label>}
    </div>
  );
}

function activeChips(params: URLSearchParams) {
  const chips: { key: string; label: string; keys: string[] }[] = [];
  const mode = currentMode(params);
  if (params.get('free') === 'true') chips.push({ key: 'free', label: 'Free to view', keys: ['free'] });
  if (mode) chips.push({ key: 'mode', label: mode.short, keys: ['purpose', 'type'] });
  else {
    if (params.get('purpose')) chips.push({ key: 'purpose', label: params.get('purpose') === 'RENT' ? 'For rent' : 'For sale', keys: ['purpose'] });
    if (params.get('type')) chips.push({ key: 'type', label: params.get('type') === 'Plot' ? 'Land' : 'Houses', keys: ['type'] });
  }
  if (params.get('locality')) chips.push({ key: 'locality', label: params.get('locality')!, keys: ['locality'] });
  if (params.get('bedrooms')) chips.push({ key: 'bedrooms', label: `${params.get('bedrooms')}+ bedrooms`, keys: ['bedrooms'] });
  if (params.get('minPrice') || params.get('maxPrice')) {
    const min = params.get('minPrice') ? moneyShort(Number(params.get('minPrice')) * 100) : 'Any';
    const max = params.get('maxPrice') ? moneyShort(Number(params.get('maxPrice')) * 100) : 'Any';
    chips.push({ key: 'price', label: `${min} – ${max}`, keys: ['minPrice', 'maxPrice'] });
  }
  if (params.get('furnishing')) chips.push({ key: 'furnishing', label: params.get('furnishing')!, keys: ['furnishing'] });
  if (params.get('parking')) chips.push({ key: 'parking', label: params.get('parking') === 'CAR' ? 'Car parking' : 'Bike parking', keys: ['parking'] });
  if (params.get('amenities')) chips.push({ key: 'amenities', label: AMENITIES.filter((a) => params.get('amenities')!.split(',').includes(a.value)).map((a) => a.label).join(', ') || 'Amenities', keys: ['amenities'] });
  if (params.get('tenant')) chips.push({ key: 'tenant', label: params.get('tenant') === 'FAMILY' ? 'Family' : 'Bachelors', keys: ['tenant'] });
  if (params.get('maxDeposit')) chips.push({ key: 'deposit', label: `Deposit up to ${moneyShort(Number(params.get('maxDeposit')) * 100)}`, keys: ['maxDeposit'] });
  if (params.get('availableBy')) chips.push({ key: 'available', label: `Move in by ${date(`${params.get('availableBy')}T00:00:00`)}`, keys: ['availableBy'] });
  if (params.get('pets') === 'true') chips.push({ key: 'pets', label: 'Pets allowed', keys: ['pets'] });
  if (params.get('minArea') || params.get('maxArea')) chips.push({ key: 'area', label: `${params.get('minArea') || 0} – ${params.get('maxArea') || 'any'} sq.ft`, keys: ['minArea', 'maxArea'] });
  if(params.get('type')==='Plot'){
    LAND_FILTERS.forEach(([key,label,options])=>{if(params.get(key))chips.push({key,label:`${label}: ${optionLabel(options,params.get(key))}`,keys:[key]});});
    if(params.get('minRoadWidth'))chips.push({key:'minRoadWidth',label:`Road width: ${params.get('minRoadWidth')}+ ft`,keys:['minRoadWidth']});
    if(params.get('minOpenSides'))chips.push({key:'minOpenSides',label:`${params.get('minOpenSides')}+ open sides`,keys:['minOpenSides']});
  }
  return chips;
}

import { landRows } from '../lib/land';
import { AccessImage } from '../components/AccessImage';
import { Building2, GitCompareArrows, Heart, Search, Trash2, X } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { EmptyState, ErrorState, PageLoader } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import {
  AMENITIES, area, availableLabel, depositLabel, distanceLabel, facingLabel, floorLabel, money, NEARBY_PLACES, NOT_SPECIFIED,
  openSidesLabel, parkingLabel, petsLabel, propertyAgeLabel, purposeLabel, tenantLabel, typeLabel,
} from '../lib/format';
import { usePageMeta } from '../lib/hooks';
import { COMPARE_LIMIT, useShortlist } from '../lib/shortlist';
import type { Property } from '../types';

/** Shown where a detail does not apply to that kind of property (e.g. deposit for land). */
const NA = '—';

type Row = {
  label: string;
  value: (p: Property) => string;
  /** Lower is better: the lowest value is highlighted when properties differ. */
  lowest?: (p: Property) => number | null | undefined;
  /** When to highlight the lowest value at all (e.g. prices only when all are rent or all are sale). */
  comparable?: (items: Property[]) => boolean;
};
type Section = { title: string; rows: Row[]; show?: (items: Property[]) => boolean };

const isHouse = (p: Property) => p.propertyType !== 'Plot';
const isRentHouse = (p: Property) => isHouse(p) && p.purpose === 'RENT';
const houseOnly = (fn: (p: Property) => string) => (p: Property) => (isHouse(p) ? fn(p) : NA);
const rentOnly = (fn: (p: Property) => string) => (p: Property) => (isRentHouse(p) ? fn(p) : NA);
const amenity = (value: string) => houseOnly((p) => (p.amenities?.length ? (p.amenities.includes(value) ? 'Yes' : 'No') : NOT_SPECIFIED));

const TRANSPORT = ['BUS_STOP', 'BUS_DEPOT', 'RAILWAY_STATION'] as const;
function nearestTransport(p: Property) {
  const options = TRANSPORT.filter((k) => typeof p.nearby?.[k] === 'number').map((k) => ({ k, km: p.nearby![k]! }));
  if (!options.length) return NOT_SPECIFIED;
  const best = options.sort((a, b) => a.km - b.km)[0]!;
  return `${NEARBY_PLACES.find((n) => n.value === best.k)!.label}, ${distanceLabel(best.km)}`;
}

const sections: Section[] = [
  {title:'Land details',show:items=>items.some(p=>!isHouse(p)),rows:['Land type','Road access','Road width','Plot dimensions','Land facing','Open sides','Open-side directions','Boundary / fencing','Approval status (owner reported)','Electricity','Water'].map(label=>({label,value:(p:Property)=>isHouse(p)?NA:landRows(p).find(([key])=>key===label)?.[1]||NOT_SPECIFIED}))},
  {
    title: 'Overview',
    rows: [
      { label: 'Type', value: (p) => `${typeLabel(p.propertyType)} · ${purposeLabel(p.purpose).toLowerCase()}` },
      { label: 'Price', value: (p) => `${money(p.priceMinor)}${p.purpose === 'RENT' ? ' / month' : ''}`, lowest: (p) => p.priceMinor, comparable: (items) => new Set(items.map((p) => p.purpose)).size === 1 },
      { label: 'Locality', value: (p) => `${p.locality}, ${p.district}` },
      { label: 'Area', value: (p) => area(p.areaSqft, !isHouse(p)) },
      { label: 'Bedrooms', value: houseOnly((p) => (p.bedrooms == null ? NOT_SPECIFIED : String(p.bedrooms))) },
      { label: 'Bathrooms', value: houseOnly((p) => (p.bathrooms == null ? NOT_SPECIFIED : String(p.bathrooms))) },
    ],
  },
  {
    title: 'Rental terms',
    show: (items) => items.some(isRentHouse),
    rows: [
      { label: 'Deposit', value: rentOnly((p) => depositLabel(p.depositMinor)), lowest: (p) => (isRentHouse(p) ? p.depositMinor : null) },
      { label: 'Available', value: rentOnly((p) => availableLabel(p.availableFrom)) },
      { label: 'Preferred tenant', value: rentOnly((p) => tenantLabel(p.tenantPreference)) },
      { label: 'Pets', value: rentOnly((p) => petsLabel(p.petsAllowed)) },
    ],
  },
  {
    title: 'Building and amenities',
    show: (items) => items.some(isHouse),
    rows: [
      { label: 'Furnishing', value: houseOnly((p) => p.furnishing || NOT_SPECIFIED) },
      { label: 'Property age', value: houseOnly((p) => propertyAgeLabel(p.propertyAge)) },
      { label: 'Floor', value: houseOnly((p) => floorLabel(p.floorNumber)) },
      { label: 'Parking', value: houseOnly((p) => parkingLabel(p.parking)) },
      ...AMENITIES.map((a) => ({ label: a.label, value: amenity(a.value) })),
      { label: 'House facing', value: houseOnly((p) => facingLabel(p.facing)) },
      { label: 'Open sides', value: houseOnly((p) => openSidesLabel(p.openSides)) },
    ],
  },
  {
    title: 'Nearby and transport',
    rows: [
      { label: 'Nearest transport', value: nearestTransport },
      ...NEARBY_PLACES.map((n) => ({ label: n.label, value: (p: Property) => distanceLabel(p.nearby?.[n.value]), lowest: (p: Property) => p.nearby?.[n.value] })),
    ],
  },
];

/** Index of the single lowest value, when at least two properties have one and they differ. */
function lowestIndex(items: Property[], pick: (p: Property) => number | null | undefined) {
  const values = items.map(pick);
  const known = values.filter((v): v is number => typeof v === 'number');
  if (known.length < 2 || new Set(known).size < 2) return -1;
  const min = Math.min(...known);
  return values.filter((v) => v === min).length === 1 ? values.indexOf(min) : -1;
}

export function Compare() {
  const { user, token } = useAuth();
  const { compare, removeCompare, clearCompare } = useShortlist();
  const [items, setItems] = useState<Property[] | null>(null);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState(0);
  usePageMeta('Compare properties', 'Compare shortlisted houses and land side by side on Vilha.', { noindex: true });
  const ids = compare.map((c) => c.id).join(',');

  useEffect(() => {
    if (!ids) { setItems([]); return; }
    let alive = true;
    setError('');
    token().then(t=>api<{ items: Property[] }>(`/v1/properties/compare?ids=${encodeURIComponent(ids)}`,{},t))
      .then((r) => {
        if (!alive) return;
        const found = new Set(r.items.map((p) => p.id));
        // Drop properties that were sold, rented or removed since they were added.
        const gone = ids.split(',').filter((id) => !found.has(id));
        gone.forEach(removeCompare);
        setMissing((n) => n + gone.length);
        setItems(r.items);
      })
      .catch((err) => { if (alive) setError(errorMessage(err)); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids,token]);

  const header = (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="eyebrow">Your shortlist</p>
        <h1 className="mt-2 text-[1.75rem] font-extrabold sm:text-4xl">Compare properties</h1>
        <p className="mt-2 text-muted">Up to {COMPARE_LIMIT} properties side by side. Tap <strong className="text-ink">Add to compare</strong> on any property to add it here.</p>
      </div>
      {compare.length > 0 && <button type="button" className="btn btn-outline btn-sm" onClick={clearCompare}><Trash2 />Clear all</button>}
    </div>
  );

  if (error) return <div className="container-x py-10">{header}<div className="mt-8 rounded-3xl border border-line bg-white"><ErrorState message={error} title="The comparison could not load" /></div></div>;
  if (!items) return <PageLoader label="Loading comparison…" />;

  if (!items.length) {
    return (
      <div className="container-x py-10">
        {header}
        <div className="mt-8 rounded-3xl border border-dashed border-line bg-white">
          <EmptyState icon={GitCompareArrows} title="Nothing to compare yet" action={(
            <div className="flex flex-wrap justify-center gap-2">
              <Link to="/properties" className="btn btn-primary"><Search />Browse properties</Link>
              {user && <Link to="/dashboard?tab=saved" className="btn btn-outline"><Heart />From my wishlist</Link>}
            </div>
          )}>
            {missing ? 'The properties you picked are no longer listed. ' : ''}While browsing, tap “Add to compare” on the properties you like. You can also add them from your wishlist.
          </EmptyState>
        </div>
      </div>
    );
  }

  return (
    <div className="container-x py-10 pb-16">
      {header}
      {missing > 0 && <p className="mt-4 text-sm text-muted">{missing === 1 ? 'One property was' : `${missing} properties were`} removed because {missing === 1 ? 'it is' : 'they are'} no longer listed.</p>}

      <div className="mt-8 overflow-x-auto rounded-[22px] border border-line bg-white">
        <table className="w-full min-w-max border-collapse text-left text-[14px]">
          <caption className="sr-only">Comparison of {items.length} properties</caption>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 w-28 min-w-28 border-b border-line bg-white p-3 align-bottom text-xs font-bold uppercase tracking-wide text-muted sm:w-40 sm:min-w-40 sm:p-4">Property</th>
              {items.map((p) => (
                <th key={p.id} scope="col" className="w-48 min-w-48 border-b border-l border-line p-3 align-top font-normal sm:w-60 sm:min-w-60 sm:p-4">
                  <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-canvas">
                    {p.imageUrls[0] ? <AccessImage src={p.imageUrls[0]} alt="" loading="lazy" className="size-full object-cover" /> : <div className="grid size-full place-items-center text-subtle"><Building2 className="size-8" aria-hidden="true" /></div>}
                    <button type="button" className="absolute right-2 top-2 grid size-8 place-items-center rounded-full bg-white/95 text-ink shadow hover:scale-105" aria-label={`Remove ${p.title} from compare`} onClick={() => removeCompare(p.id)}><X className="size-4" /></button>
                  </div>
                  {p.isFree?<span className="badge badge-success mt-2">FREE</span>:<p className="mt-2 text-sm">{p.previouslyUnlocked?'Unlocked':`${p.creditCost??1} credits to unlock`}</p>}
                  <Link to={`/properties/${p.slug}`} className="mt-3 line-clamp-2 block font-bold leading-snug text-ink hover:text-brand-strong">{p.title}</Link>
                </th>
              ))}
              {items.length < 2 && (
                <th scope="col" className="w-48 min-w-48 border-b border-l border-line p-4 align-middle font-normal sm:w-60 sm:min-w-60">
                  <Link to="/properties" className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line p-6 text-center text-sm font-semibold text-muted hover:border-ink hover:text-ink"><Search className="size-5" />Add another property</Link>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {sections.filter((s) => !s.show || s.show(items)).map((section) => (
              <Fragment key={section.title}>
                <tr>
                  <th scope="rowgroup" colSpan={items.length + (items.length < 2 ? 2 : 1)} className="bg-canvas px-3 py-2 text-xs font-bold uppercase tracking-wide text-ink sm:px-4">
                    <span className="sticky left-3 sm:left-4">{section.title}</span>
                  </th>
                </tr>
                {section.rows.map((row) => {
                  const best = row.lowest && (!row.comparable || row.comparable(items)) ? lowestIndex(items, row.lowest) : -1;
                  return (
                    <tr key={row.label} className="border-t border-line">
                      <th scope="row" className="sticky left-0 z-10 bg-white p-3 text-[13px] font-semibold text-muted sm:p-4">{row.label}</th>
                      {items.map((p, i) => {
                        const value = row.value(p);
                        return (
                          <td key={p.id} className={`border-l border-line p-3 align-top sm:p-4 ${value === NA || value === NOT_SPECIFIED ? 'text-subtle' : 'font-semibold text-ink'}`} title={value === NA ? 'Not applicable' : undefined}>
                            {value}
                            {i === best && <span className="badge badge-success ml-2 align-middle">Lowest</span>}
                          </td>
                        );
                      })}
                      {items.length < 2 && <td className="border-l border-line" />}
                    </tr>
                  );
                })}
              </Fragment>
            ))}
            <tr className="border-t border-line">
              <th scope="row" className="sticky left-0 z-10 bg-white p-3 sm:p-4"><span className="sr-only">Open</span></th>
              {items.map((p) => (
                <td key={p.id} className="border-l border-line p-3 sm:p-4"><Link to={`/properties/${p.slug}`} className="btn btn-primary btn-sm w-full">View property</Link></td>
              ))}
              {items.length < 2 && <td className="border-l border-line" />}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-sm text-muted">“{NOT_SPECIFIED}” means the owner has not added that detail yet. “{NA}” means it does not apply, for example a deposit for land.</p>
    </div>
  );
}

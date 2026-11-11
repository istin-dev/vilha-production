import { ArrowRight, BadgeIndianRupee, Building2, CheckCircle2, Eye, Gift, Home as HomeIcon, KeyRound, LandPlot, MapPin, MessageCircle, Search, ShieldCheck, UserRoundCheck } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PropertyCard } from '../components/PropertyCard';
import { CardSkeletonGrid, EmptyState, ErrorState, Notice } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { budgetSteps, moneyShort, searchModes, type SearchMode } from '../lib/format';
import { useConfig, usePageMeta } from '../lib/hooks';
import { useAuth } from '../AuthContext';
import type { Property, SearchResult } from '../types';

const modeIcons = { 'buy-house': HomeIcon, 'rent-house': KeyRound, 'buy-land': LandPlot } as const;
const modeHints = { 'buy-house': 'Homes and villas to own', 'rent-house': 'Homes on monthly rent', 'buy-land': 'Plots and farm land' } as const;

export function Home() {
  const { district, freeProperties, ownerPackEnabled } = useConfig();
  const { access, accessLoading, token } = useAuth();
  // Hidden for members with a plan, and while we are still finding out.
  const unlimited = false;
  usePageMeta('', `Houses for sale and rent, and land for sale in ${district} district, listed directly by owners. No brokerage.`);
  const navigate = useNavigate();
  const [mode, setMode] = useState<SearchMode>(searchModes[0]);
  const [locality, setLocality] = useState('');
  const [budget, setBudget] = useState('');
  const [localities, setLocalities] = useState<string[]>([]);
  const [latest, setLatest] = useState<SearchResult | null>(null);
  const [free, setFree] = useState<Property[]>([]);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    setLatest(null);
    token().then(t=>api<SearchResult>('/v1/properties?limit=6&sort=newest',{},t)).then(setLatest).catch((err) => setError(errorMessage(err)));
    token().then(t=>api<SearchResult>('/v1/properties?free=true&limit=6',{},t)).then((r) => setFree(r.items)).catch(() => setFree([]));
  }, [token]);

  useEffect(() => {
    load();
    api<{ localities: { locality: string }[] }>('/v1/localities').then((r) => setLocalities(r.localities.map((l) => l.locality))).catch(() => undefined);
  }, [load]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const params = new URLSearchParams({ purpose: mode.purpose, type: mode.type });
    if (locality.trim()) params.set('locality', locality.trim());
    if (budget) params.set('maxPrice', budget);
    navigate(`/properties?${params}`);
  };

  const chooseMode = (next: SearchMode) => {
    setMode(next);
    setBudget('');
  };

  return (
    <>
      {latest?.items.some((property) => property.id.startsWith('sample-')) && <div className="container-x pt-5"><Notice tone="info">Listings marked [Sample] demonstrate the website. They are not offers of real properties and do not establish availability. These examples are not genuine property offers.</Notice></div>}
      {/* Hero with guided search */}
      <section className="relative isolate overflow-hidden bg-ink">
        <picture>
          <source media="(max-width: 700px)" srcSet="/hero-900.jpg" />
          <img src="/hero-1600.jpg" alt="" className="absolute inset-0 -z-10 size-full object-cover" fetchPriority="high" />
        </picture>
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-ink/95 via-ink/80 to-ink/35" />
        <div className="container-x pb-14 pt-12 sm:pb-20 sm:pt-16 lg:pb-24 lg:pt-20">
          <p className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[13px] font-semibold text-white backdrop-blur">
            <MapPin className="size-4 text-[#5fe0c8]" aria-hidden="true" />{district} district, Tamil Nadu
          </p>
          <h1 className="mt-5 max-w-3xl text-[2.2rem] font-extrabold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-[3.4rem]">
            Houses and land, <span className="gradient-text">straight from the owner.</span>
          </h1>
          <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-white/80">
            Buy or rent a house, or buy land in {district}. Talk to owners directly — no brokers, no brokerage.
          </p>

          {/* Payment-provider disclosure: hidden on phones for a clean hero; still on tablet/desktop, Plans, About and Terms. */}
          <p className="mt-3 hidden max-w-xl text-sm leading-relaxed text-white/75 sm:block">Unlock property details and owner contacts with credits. Sale and rent payments are made directly to owners, not to Vilha.</p>

          <form onSubmit={submit} className="mt-8 max-w-4xl rounded-3xl bg-white p-4 shadow-[var(--shadow-pop)] sm:p-6" role="search" aria-label="Find a property">
            <fieldset>
              <legend className="text-[15px] font-bold text-ink">1. What are you looking for?</legend>
              <div className="mt-3 grid grid-cols-3 gap-2 sm:gap-3" role="radiogroup" aria-label="What are you looking for?">
                {searchModes.map((item) => {
                  const Icon = modeIcons[item.id];
                  const active = mode.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => chooseMode(item)}
                      className="flex flex-col items-center gap-1.5 rounded-2xl border-2 border-line px-2 py-3 text-center transition-colors hover:border-[#c6cad9] aria-checked:border-ink aria-checked:bg-ink aria-checked:text-white sm:flex-row sm:gap-3 sm:px-4 sm:py-3.5 sm:text-left"
                    >
                      <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${active ? 'bg-white/15' : 'bg-brand-soft text-brand-strong'}`}><Icon className="size-5" aria-hidden="true" /></span>
                      <span>
                        <span className="block text-[14px] font-bold leading-tight sm:text-[15px]">{item.label}</span>
                        <span className={`hidden text-[13px] sm:block ${active ? 'text-white/70' : 'text-muted'}`}>{modeHints[item.id]}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div className="mt-5 grid gap-4 sm:grid-cols-[1.4fr_1fr]">
              <label className="block">
                <span className="text-[15px] font-bold text-ink">2. Where?</span>
                <span className="field-icon mt-2 block">
                  <MapPin aria-hidden="true" />
                  <input className="field !min-h-[50px]" list="home-localities" value={locality} onChange={(e) => setLocality(e.target.value)} placeholder={`Any area in ${district}`} autoComplete="off" />
                </span>
                <datalist id="home-localities">{localities.map((item) => <option key={item} value={item} />)}</datalist>
              </label>
              <label className="block">
                <span className="text-[15px] font-bold text-ink">3. {mode.purpose === 'RENT' ? 'Monthly rent up to' : 'Budget up to'}</span>
                <select className="field mt-2 !min-h-[50px]" value={budget} onChange={(e) => setBudget(e.target.value)}>
                  <option value="">Any budget</option>
                  {budgetSteps[mode.purpose].map((value) => <option key={value} value={value}>{moneyShort(value * 100)}{mode.purpose === 'RENT' ? ' / month' : ''}</option>)}
                </select>
              </label>
            </div>
            <button className="btn btn-accent btn-lg btn-block mt-5"><Search />Show {mode.short.toLowerCase()}</button>
          </form>
          <nav className="mt-4 flex flex-wrap gap-3" aria-label="Property shortcuts"><Link to="/properties?free=true" className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-4 py-2 text-sm font-semibold text-white hover:bg-white/20"><Gift className="size-4"/>Free to view</Link><Link to="/dashboard?tab=unlocked" className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-4 py-2 text-sm font-semibold text-white hover:bg-white/20"><Eye className="size-4"/>Unlocked properties</Link></nav>

          <ul className="mt-7 flex flex-wrap gap-x-7 gap-y-3 text-sm font-semibold text-white/85">
            {['Zero brokerage', 'Talk to owners directly', 'Every listing reviewed'].map((item) => (
              <li key={item} className="flex items-center gap-2"><CheckCircle2 className="size-[18px] text-[#5fe0c8]" aria-hidden="true" />{item}</li>
            ))}
          </ul>
        </div>
      </section>

      {/* Free to view */}
      {free.length > 0 && !unlimited && (
        <section className="container-x py-14 sm:py-16">
          <SectionHeading eyebrow="Free to view" title={`${free.length === 1 ? 'This property is' : `These ${free.length} properties are`} free to view`} link={{ to: '/properties?free=true', label: 'See all free properties' }} />
          <p className="mt-2 max-w-2xl text-[15px] text-muted">Properties labeled FREE need no credits. Paid properties show their credit cost before unlocking. Unlocks include the photos and contact details for that property only.</p>
          <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {free.map((property) => <PropertyCard key={property.id} property={property} />)}
          </div>
        </section>
      )}

      {/* Latest listings */}
      <section className="bg-white py-14 sm:py-16">
        <div className="container-x">
          <SectionHeading eyebrow="Fresh on Vilha" title="Recently listed" link={latest && latest.total > 6 ? { to: '/properties', label: `View all ${latest.total}` } : { to: '/properties', label: 'Browse all properties' }} />
          <div className="mt-8">
            {error ? <ErrorState message={error} onRetry={load} title="Listings could not load" /> : !latest ? <CardSkeletonGrid count={3} /> : latest.items.length ? (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {latest.items.map((property) => <PropertyCard key={property.id} property={property} />)}
              </div>
            ) : (
              <div className="rounded-3xl border border-dashed border-line bg-canvas">
                <EmptyState icon={Building2} title="New listings are on their way" action={<Link to="/list-property" className="btn btn-primary">List your property<ArrowRight /></Link>}>
                  Owners in {district} are adding their houses and land. Be one of the first to list yours{ownerPackEnabled ? '.' : ' — it’s free.'}
                </EmptyState>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Browse by need */}
      <section className="container-x py-14 sm:py-16">
        <SectionHeading eyebrow="Start exploring" title="What do you need?" />
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {searchModes.map((item) => {
            const Icon = modeIcons[item.id];
            return (
              <Link key={item.id} to={`/properties?purpose=${item.purpose}&type=${item.type}`} className="group flex items-center gap-4 rounded-[18px] border border-line bg-white p-5 transition-all hover:-translate-y-0.5 hover:border-transparent hover:shadow-[var(--shadow-lift)] sm:p-6">
                <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-strong transition-colors group-hover:bg-ink group-hover:text-white"><Icon className="size-6" aria-hidden="true" /></span>
                <span className="flex-1">
                  <span className="block text-[17px] font-bold text-ink">{item.short}</span>
                  <span className="mt-0.5 block text-sm text-muted">{modeHints[item.id]}</span>
                </span>
                <ArrowRight className="size-5 text-subtle transition-transform group-hover:translate-x-1 group-hover:text-ink" aria-hidden="true" />
              </Link>
            );
          })}
        </div>
      </section>

      {/* How it works */}
      <section className="bg-white py-14 sm:py-16">
        <div className="container-x">
          <SectionHeading eyebrow="How Vilha works" title="Three steps to your next move" />
          <ol className="mt-10 grid gap-5 md:grid-cols-3">
            {[
              { icon: Search, title: 'Search and shortlist', copy: 'Choose house or land, pick an area and budget, and save the places you like.' },
              { icon: BadgeIndianRupee, title: 'See full details', copy: 'Browse property previews free. Use credits to unlock individual properties, including additional photos and contact details.' },
              { icon: MessageCircle, title: 'Talk to the owner', copy: 'Call, WhatsApp or send an enquiry. Visit the property and check documents before you pay.' },
            ].map(({ icon: Icon, title, copy }, index) => (
              <li key={title} className="relative rounded-[22px] border border-line bg-canvas p-7">
                <span className="absolute right-6 top-5 text-5xl font-extrabold text-line" aria-hidden="true">0{index + 1}</span>
                <span className="grid size-12 place-items-center rounded-2xl bg-ink text-white"><Icon className="size-6" aria-hidden="true" /></span>
                <h3 className="mt-5 text-lg font-bold">{title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-muted">{copy}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Owner CTA */}
      <section className="container-x py-14 sm:py-16">
        <div className="relative overflow-hidden rounded-[28px] bg-ink px-6 py-12 sm:px-12 sm:py-14">
          <div className="absolute -right-24 -top-24 size-80 rounded-full opacity-40 blur-3xl" style={{ background: 'var(--gradient-brand)' }} aria-hidden="true" />
          <div className="relative grid items-center gap-8 lg:grid-cols-[1.4fr_1fr]">
            <div>
              <p className="eyebrow !text-[#5fe0c8]">For property owners</p>
              <h2 className="mt-3 text-3xl font-extrabold text-white sm:text-4xl">Sell or rent without a broker.</h2>
              <p className="mt-4 max-w-xl text-[16px] leading-relaxed text-white/75">
                List your houses and land{ownerPackEnabled ? '' : ' for free'}. Add photos, set your price and get enquiries straight from serious buyers and tenants.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:justify-end">
              <Link to="/list-property" className="btn btn-accent btn-lg">{ownerPackEnabled ? 'List your property' : 'List your property free'}<ArrowRight /></Link>
              <Link to="/contact" className="btn btn-lg border-white/25 bg-white/5 text-white hover:bg-white/10">Talk to us</Link>
            </div>
          </div>
        </div>
      </section>

      {/* Trust + FAQ */}
      <section className="bg-white py-14 sm:py-16">
        <div className="container-x grid gap-12 lg:grid-cols-[1fr_1.3fr]">
          <div>
            <p className="eyebrow">Why people choose Vilha</p>
            <h2 className="mt-3 text-3xl font-extrabold">Local, direct and transparent.</h2>
            <ul className="mt-8 space-y-5">
              {[
                { icon: UserRoundCheck, title: 'Owner-direct', copy: 'Speak to the person who owns the property, not a middleman.' },
                { icon: ShieldCheck, title: 'Reviewed before publishing', copy: 'Our team reviews every listing and removes misleading content.' },
                { icon: Gift, title: 'Free to start', copy: 'Browse properties free and contact the same admin-selected owners free.' },
              ].map(({ icon: Icon, title, copy }) => (
                <li key={title} className="flex gap-4">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-strong"><Icon className="size-5" aria-hidden="true" /></span>
                  <div><h3 className="font-bold">{title}</h3><p className="mt-1 text-[15px] text-muted">{copy}</p></div>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="text-xl font-bold">Frequently asked questions</h2>
            <div className="mt-5 divide-y divide-line rounded-2xl border border-line">
              {[
                ['Is Vilha a broker?', 'No. Owners list their own houses and land, and you contact them directly. Vilha does not charge brokerage on any sale or rental.'],
                ['What can I see for free?', 'Browse cover photos, prices, amenities and locality free. Unlock a paid property to read its full description, view additional photos and contact the owner. Properties labeled FREE need no credits. Paid properties display their cost before unlocking; unlocked access uses no additional credits unless an administrator locks it again.'],
                ['How are listings checked?', 'Every listing is reviewed by the Vilha team before it is published. We check the listing content, but we do not inspect properties or verify legal ownership — always visit and check documents yourself.'],
                ['How much does it cost to list a property?', ownerPackEnabled ? 'A small listing fee applies. You will see the amount before you pay, on the last step of listing your property.' : 'Listing your house or land on Vilha is free.'],
              ].map(([question, answer]) => (
                <details key={question} className="group px-5 py-4 [&_summary::-webkit-details-marker]:hidden">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-ink">
                    {question}
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-canvas text-lg leading-none transition-transform group-open:rotate-45" aria-hidden="true">+</span>
                  </summary>
                  <p className="mt-3 text-[15px] leading-relaxed text-muted">{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

function SectionHeading({ eyebrow, title, link }: { eyebrow: string; title: string; link?: { to: string; label: string } }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h2 className="mt-2 text-[1.75rem] font-extrabold sm:text-[2rem]">{title}</h2>
      </div>
      {link && <Link to={link.to} className="link inline-flex shrink-0 items-center gap-1.5">{link.label}<ArrowRight className="size-4" /></Link>}
    </div>
  );
}

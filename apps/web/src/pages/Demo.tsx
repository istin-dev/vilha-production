import { ArrowLeft, ArrowRight, Check, CircleHelp, Home, KeyRound, LandPlot, Lightbulb, ListPlus, MousePointer2, Phone, Search, Unlock, ZoomIn, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMobileTabBar } from '../components/MobileTabBar';
import { Modal } from '../components/ui';
import { usePageMeta } from '../lib/hooks';

type Step = { title: string; instructions: string; click: string; image: string; tip: string };
type Guide = { title: string; icon: LucideIcon; destination: string; steps: Step[] };
const signIn: Step = {
  title: 'Sign in when asked',
  instructions: 'Enter your email address and password, then choose Sign in. New to Vilha? Choose Create an account. You can also use the Google sign-in option shown on the page.',
  click: 'Sign in', image: 'sign-in',
  tip: 'Vilha returns you to the page you were using after you sign in. You do not need an account to browse properties.',
};

function browsing(id: string, title: string, icon: LucideIcon, purpose: string, type: string): Guide {
  const rent = purpose === 'RENT';
  const land = type === 'Plot';
  return { title, icon, destination: `/properties?purpose=${purpose}&type=${type}`, steps: [
    {
      title: land ? 'Find land for sale' : rent ? 'Find houses for rent' : 'Find houses for sale',
      instructions: `Choose ${land ? 'Buy land' : rent ? 'Rent a house' : 'Buy a house'} in the top menu. Use Area / locality and ${rent ? 'Monthly rent' : 'Budget'} to narrow your search. Results update as you change the filters.`,
      click: land ? 'Land for sale' : rent ? 'Houses for rent' : 'Houses for sale', image: `${id}-filters`,
      tip: `On a phone, tap Filters above the results to see these choices.${land ? ' You can also filter by land type and road access.' : rent ? ' Rental filters also include deposit, tenant preference and availability.' : ' You can also filter by bedrooms and other house details.'}`,
    },
    {
      title: 'Open a property you like',
      instructions: `Look at the ${rent ? 'monthly rent' : 'price'}, location and area on each property card. Tap the card to open its page and see the available photos and details.`,
      click: 'Property card', image: `${id}-open`,
      tip: 'The screen here uses an example listing. The available properties and prices on Vilha may be different.',
    },
    signIn,
    {
      title: 'Unlock the property details',
      instructions: 'On the property page, find the unlock button. Sign in if asked, check the credit cost shown, then choose Unlock Property. This opens the full description, additional photos and owner contact options.',
      click: 'Unlock Property', image: 'unlock',
      tip: 'FREE properties need no credits. Other properties unlock separately using the displayed number of credits. If you need credits, View credit packs takes you to Plans; purchases depend on availability.',
    },
    {
      title: rent ? 'Contact the owner and arrange a visit' : 'Speak to the owner before buying',
      instructions: `After unlocking, use Call or WhatsApp when a phone number is available. Or write in Message the owner and choose Send enquiry. ${rent ? 'Ask about rent, deposit, availability and a viewing.' : land ? 'Arrange a visit and ask about title documents, approvals and road access.' : 'Arrange a visit, discuss the price and check ownership documents.'}`,
      click: 'Send enquiry', image: 'contact',
      tip: `Vilha connects you with the owner. ${rent ? 'Rent and deposit' : 'Property payments'} are arranged directly with the owner, outside Vilha. Visit and check the details before paying.`,
    },
  ] };
}

function listing(kind: 'sale' | 'rent' | 'land', title: string, icon: LucideIcon): Guide {
  const land = kind === 'land';
  const rent = kind === 'rent';
  return { title, icon, destination: '/list-property', steps: [
    { ...signIn, title: 'Open List property and sign in', instructions: 'Choose List property in the top menu. Sign in with your email and password, or create an account if this is your first visit. Vilha will then open the listing form.', tip: 'You can read this entire guide without signing in. Your real listing starts only when you choose Get Started.' },
    {
      title: land ? 'Choose Land' : rent ? 'Choose House, then Rent out' : 'Choose House, then Sell',
      instructions: `In Basics, choose ${land ? 'Land. Vilha lists land for sale only' : rent ? 'House, then Rent out to find a tenant' : 'House, then Sell to find a buyer'}. Choose Continue to move to Details.`,
      click: land ? 'Land' : rent ? 'Rent out' : 'Sell', image: `list-${kind}-basics`,
      tip: 'The listing form starts with House and Sell selected. Check these choices before continuing, especially if you have a saved draft.',
    },
    {
      title: 'Tell people about your property',
      instructions: `Add a clear listing title, locality, ${rent ? 'monthly rent' : 'expected price'} and area. ${land ? 'Choose the land type and road access. Add optional land details you know.' : rent ? 'Add house details and any deposit, availability and tenant preferences.' : 'Add house details such as bedrooms, bathrooms and amenities.'} Scroll down to enter the full address and a helpful description, then choose Continue.`,
      click: 'Listing title', image: `list-${kind}-details`,
      tip: 'Fields marked * are required. The exact address is kept private. Use your own accurate details instead of the example values shown here.',
    },
    {
      title: 'Add your own property photos',
      instructions: `Tap ${land ? 'Land photos' : 'a photo category, such as Exterior'}, then select photos from your phone or computer. ${land ? 'Show the land and its surroundings clearly.' : 'Use the matching categories for rooms and exterior views.'} Check the cover photo and choose Continue when ready.`,
      click: land ? 'Land photos' : 'Exterior', image: `list-${kind}-photos`,
      tip: 'Use recent photos of your own property. Keep personal documents, contact numbers and exact directions out of public photos. Photos stay private until approval.',
    },
    {
      title: 'Check everything and submit for review',
      instructions: 'In Review, check your details and fix any missing information. Enter your 10-digit Indian mobile number so people can contact you. Read and tick the confirmation, then choose Submit for review. You can use Save draft if you want to finish later.',
      click: 'Submit for review', image: `list-${kind}-review`,
      tip: 'Submitting sends your listing to the Vilha team for review. It appears publicly after approval. Check its status in Dashboard → My listings.',
    },
  ] };
}

const guides: Record<string, Guide> = {
  'buy-house': browsing('buy-house', 'Buy a House', Home, 'SALE', 'House'),
  'rent-house': browsing('rent-house', 'Rent a House', KeyRound, 'RENT', 'House'),
  'buy-land': browsing('buy-land', 'Buy a Land', LandPlot, 'SALE', 'Plot'),
  'list-sale': listing('sale', 'List a house for sale', Home),
  'list-rent': listing('rent', 'List a house for rent', KeyRound),
  'list-land': listing('land', 'List land for sale', LandPlot),
};
const choices = [
  { id: 'buy-house', title: 'Buy a House', description: 'Find a home and connect with its owner.', icon: Home, preview: 'buy-house-open' },
  { id: 'rent-house', title: 'Rent a House', description: 'Find a rental and arrange a viewing.', icon: KeyRound, preview: 'rent-house-open' },
  { id: 'buy-land', title: 'Buy a Land', description: 'Explore land and ask the owner for details.', icon: LandPlot, preview: 'buy-land-open' },
  { id: 'list', title: 'List a Property', description: 'Show your property to buyers or tenants.', icon: ListPlus, preview: 'list-sale-basics' },
];

export function Demo() {
  const [params] = useSearchParams();
  const selected = params.get('guide') || '';
  const guide = Object.hasOwn(guides, selected) ? guides[selected] : undefined;
  const requestedStep = Number(params.get('step') || 1);
  const stepIndex = guide && Number.isInteger(requestedStep) ? Math.max(0, Math.min(guide.steps.length - 1, requestedStep - 1)) : 0;
  const step = guide?.steps[stepIndex];
  const [zoom, setZoom] = useState(false);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const previousSelection = useRef(`${selected}:${stepIndex}`);
  const last = Boolean(guide && stepIndex === guide.steps.length - 1);
  usePageMeta(guide ? `${guide.title} — Demo` : 'Demo', 'Learn to find houses, rent a home, buy land or list your property on Vilha with simple visual guides.');
  const navigate = useNavigate();
  const tabBar = useMobileTabBar();
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const goTo = (index: number) => { if (guide && index >= 0 && index < guide.steps.length) navigate(`/demo?guide=${selected}&step=${index + 1}`); };
  // Arrow keys move between steps (ignored while typing or when a dialog is open).
  useEffect(() => {
    if (!guide) return;
    const onKey = (event: KeyboardEvent) => {
      if (zoom || event.altKey || event.ctrlKey || event.metaKey || (event.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable]')) return;
      if (event.key === 'ArrowRight') goTo(stepIndex + 1);
      if (event.key === 'ArrowLeft') goTo(stepIndex - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  useEffect(() => {
    const selection = `${selected}:${stepIndex}`;
    setZoom(false);
    if (previousSelection.current !== selection) stepHeading.current?.focus({ preventScroll: true });
    previousSelection.current = selection;
  }, [selected, stepIndex]);

  if (!guide || !step) {
    const isListing = selected === 'list';
    const cards = isListing ? [
      { id: 'list-sale', title: 'House for sale', description: 'Find a buyer for your house.', icon: Home, preview: 'list-sale-basics' },
      { id: 'list-rent', title: 'House for rent', description: 'Find a tenant for your house.', icon: KeyRound, preview: 'list-rent-details' },
      { id: 'list-land', title: 'Land', description: 'List your land for sale.', icon: LandPlot, preview: 'list-land-details' },
    ] : choices;
    return (
      <div className="pb-16">
        <section className="relative overflow-hidden bg-ink text-white">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_10%,rgba(45,212,191,.35),transparent_45%),radial-gradient(circle_at_10%_90%,rgba(56,189,248,.25),transparent_40%)]" aria-hidden="true" />
          <div className="container-x relative py-12 sm:py-16">
            {isListing && <Link to="/demo" className="btn btn-sm mb-6 bg-white/10 text-white hover:bg-white/20"><ArrowLeft />All options</Link>}
            <p className="text-sm font-bold uppercase tracking-[0.16em] text-[#7ee0d2]">Vilha demo · A little guidance, every step</p>
            <h1 className="mt-4 max-w-2xl text-[2.1rem] font-extrabold leading-tight text-white sm:text-5xl">{isListing ? 'What would you like to list?' : 'What would you like to do?'}</h1>
            <p className="mt-4 max-w-2xl text-lg leading-relaxed text-white/80">{isListing ? 'Choose your property type. We’ll show you how to create the right listing.' : 'New to Vilha? You’re in the right place. Pick an option and we’ll walk you through it with pictures and simple instructions.'}</p>
            <ul className="mt-7 flex flex-wrap gap-2.5 text-sm font-semibold">
              {['5 simple steps', 'Real Vilha screens', 'No sign-in needed'].map((item) => (
                <li key={item} className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-white ring-1 ring-white/15"><Check className="size-4 text-[#7ee0d2]" aria-hidden="true" />{item}</li>
              ))}
            </ul>
          </div>
        </section>

        <div className="container-x -mt-px pt-10 sm:pt-12">
          <div className={`grid gap-5 ${isListing ? 'sm:grid-cols-2 lg:grid-cols-3' : 'sm:grid-cols-2 lg:grid-cols-4'}`}>
            {cards.map(({ id, title, description, icon: Icon, preview }) => (
              <Link key={id} to={`/demo?guide=${id}`} className="group flex flex-col overflow-hidden rounded-[22px] border border-line bg-white shadow-[var(--shadow-card)] transition hover:-translate-y-1 hover:border-brand hover:shadow-[var(--shadow-pop)]">
                <span className="relative block aspect-[16/7] overflow-hidden sm:aspect-[16/10] bg-gradient-to-br from-brand-soft to-[#eef1f7]">
                  <img src={`/demo/${preview}.jpg`} alt="" loading="lazy" className="absolute inset-x-5 top-5 w-[calc(100%-40px)] rounded-t-xl object-cover object-top shadow-lg transition-transform duration-300 group-hover:scale-[1.03]" />
                </span>
                <span className="flex flex-1 flex-col p-6">
                  <span className="flex items-center gap-3">
                    <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-strong"><Icon className="size-5" aria-hidden="true" /></span>
                    <span className="text-lg font-bold text-ink">{title}</span>
                  </span>
                  <span className="mt-3 flex-1 text-[15px] leading-relaxed text-muted">{description}</span>
                  <span className="mt-5 flex min-h-11 items-center gap-2 font-bold text-brand-strong">{id === 'list' ? 'Choose property type' : 'Show me how'}<ArrowRight className="size-5 transition-transform group-hover:translate-x-1" aria-hidden="true" /></span>
                </span>
              </Link>
            ))}
          </div>

          {!isListing && (
            <section className="mt-14" aria-labelledby="how-it-works">
              <h2 id="how-it-works" className="text-2xl font-extrabold sm:text-3xl">How Vilha works</h2>
              <ol className="mt-6 grid gap-4 md:grid-cols-3">
                {[
                  { icon: Search, title: 'Browse free', copy: 'See photos, prices, amenities and locality of every house and plot without signing in.' },
                  { icon: Unlock, title: 'Unlock what you like', copy: 'Use credits to open full details, all photos and the owner’s contact. FREE properties cost nothing.' },
                  { icon: Phone, title: 'Talk to the owner', copy: 'Call, WhatsApp or send an enquiry. No brokers in between.' },
                ].map(({ icon: Icon, title, copy }, index) => (
                  <li key={title} className="flex gap-4 rounded-2xl border border-line bg-white p-5">
                    <span className="relative grid size-12 shrink-0 place-items-center rounded-xl bg-ink text-white"><Icon className="size-5" aria-hidden="true" /><span className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-brand text-[11px] font-bold text-white">{index + 1}</span></span>
                    <span><span className="block font-bold text-ink">{title}</span><span className="mt-1 block text-sm leading-relaxed text-muted">{copy}</span></span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <p className="mt-10 flex items-start gap-3 rounded-2xl bg-brand-soft/60 p-4 text-sm leading-relaxed text-ink"><CircleHelp className="mt-0.5 size-5 shrink-0 text-brand-strong" aria-hidden="true" />Go at your own pace. No sign-in needed for the demo, and you can repeat any step.</p>
        </div>
      </div>
    );
  }

  const image = `/demo/${step.image}.jpg`;
  const imageAlt = `Vilha example screen: ${step.title}. The green outline highlights ${step.click}.`;
  return (
    <div className="pb-16">
      <section className="border-b border-line bg-white">
        <div className="container-x py-6 sm:py-8">
          <Link to={selected.startsWith('list-') ? '/demo?guide=list' : '/demo'} className="btn btn-ghost btn-sm -ml-3"><ArrowLeft />{selected.startsWith('list-') ? 'Change property type' : 'All options'}</Link>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-ink text-white"><guide.icon className="size-6" aria-hidden="true" /></span>
              <div><p className="eyebrow">Your visual guide</p><h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">{guide.title}</h1></div>
            </div>
            <p role="status" aria-live="polite" className="rounded-full bg-brand-soft px-4 py-1.5 text-sm font-bold text-brand-strong">Step {stepIndex + 1} of {guide.steps.length}</p>
          </div>
        </div>
      </section>

      <div className="container-x mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:mt-8 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-8">
        <nav aria-label="Guide progress" className="lg:sticky lg:top-[calc(var(--header-height)+20px)] lg:self-start">
          <ol className="flex gap-2 lg:flex-col lg:gap-1.5 lg:rounded-[20px] lg:border lg:border-line lg:bg-white lg:p-3">
            {guide.steps.map((item, index) => {
              const done = index < stepIndex;
              const current = index === stepIndex;
              return (
                <li key={item.title} className="flex-1 lg:flex-none">
                  <Link to={`/demo?guide=${selected}&step=${index + 1}`} aria-label={`Step ${index + 1}: ${item.title}`} aria-current={current ? 'step' : undefined}
                    className={`flex min-h-11 items-center gap-3 rounded-xl lg:px-3 lg:py-2.5 ${current ? 'lg:bg-ink lg:text-white' : 'lg:hover:bg-canvas'}`}>
                    <span className={`hidden size-7 shrink-0 place-items-center rounded-full text-xs font-bold lg:grid ${current ? 'bg-white text-ink' : done ? 'bg-brand-strong text-white' : 'bg-canvas text-muted'}`}>{done ? <Check className="size-3.5" aria-hidden="true" /> : index + 1}</span>
                    <span className={`hidden text-sm font-semibold leading-snug lg:block ${current ? '' : done ? 'text-ink' : 'text-muted'}`}>{item.title}</span>
                    <span className={`h-2 w-full rounded-full lg:hidden ${index <= stepIndex ? 'bg-brand-strong' : 'bg-line'}`} />
                  </Link>
                </li>
              );
            })}
          </ol>
        </nav>

        <section className="min-w-0 rounded-[22px] border border-line bg-white shadow-[var(--shadow-card)]" aria-labelledby="demo-step-title"
          onTouchStart={(event) => { const t = event.touches[0]; touchStart.current = t ? { x: t.clientX, y: t.clientY } : null; }}
          onTouchEnd={(event) => {
            const start = touchStart.current, t = event.changedTouches[0];
            touchStart.current = null;
            if (!start || !t) return;
            const dx = t.clientX - start.x, dy = t.clientY - start.y;
            // A clear sideways swipe changes the step; vertical scrolling is left alone.
            if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) goTo(stepIndex + (dx < 0 ? 1 : -1));
          }}>
          <div className="p-5 sm:p-8">
            <p className="text-sm font-bold uppercase tracking-[0.14em] text-brand-strong">Step {stepIndex + 1}</p>
            <h2 id="demo-step-title" ref={stepHeading} tabIndex={-1} className="mt-2 text-2xl font-extrabold outline-none sm:text-3xl">{step.title}</h2>
            <p className="mt-4 max-w-3xl text-[17px] leading-relaxed text-muted">{step.instructions}</p>
            <p className="mt-5 inline-flex items-center gap-2 rounded-xl bg-brand-soft px-4 py-2.5 font-semibold text-brand-strong"><MousePointer2 className="size-5 shrink-0" aria-hidden="true" />Look for: {step.click}</p>
          </div>
          <figure className="overflow-hidden bg-gradient-to-br from-brand-soft via-[#eef4f6] to-[#eef1f7] px-4 py-6 sm:px-8 sm:py-8">
            <button type="button" onClick={() => setZoom(true)} className="group relative mx-auto block w-fit max-w-full overflow-hidden rounded-2xl bg-white p-2 shadow-[var(--shadow-pop)] ring-1 ring-black/5" aria-label={`Enlarge screenshot: ${step.title}`}>
              <img key={image} src={image} alt={imageAlt} className="mx-auto max-h-[520px] w-auto max-w-full rounded-xl object-contain" />
              <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-ink/85 px-3 py-1.5 text-xs font-bold text-white opacity-90 transition group-hover:opacity-100"><ZoomIn className="size-4" aria-hidden="true" />Enlarge</span>
            </button>
            <figcaption className="mt-4 text-center text-sm leading-relaxed text-muted">Example from Vilha. The green outline shows where to click. On a phone, the layout may look different.</figcaption>
          </figure>
          <div className="p-5 sm:p-8">
            <p className="flex items-start gap-3 rounded-2xl border border-[#f4dfb0] bg-[#fff8e8] p-4 text-[15px] leading-relaxed text-ink"><Lightbulb className="mt-0.5 size-5 shrink-0 text-[#b7791f]" aria-hidden="true" /><span><strong className="font-bold">Tip: </strong>{step.tip}</span></p>
            {last && <p className="mt-5 flex items-center gap-2 font-semibold text-brand-strong"><Check className="size-5 shrink-0" aria-hidden="true" />You’re ready. Get Started opens {selected.startsWith('list-') ? 'the listing form (sign-in required).' : 'the matching property search.'}</p>}
            <p className="mt-5 hidden text-sm text-muted sm:block">Tip: use the ← → arrow keys to move between steps.</p>
            <p className="mt-5 text-sm text-muted sm:hidden">Swipe left or right to change steps.</p>
          </div>
          {/* Stays at the bottom of the screen while reading, so Next is always one tap away. */}
          <div className={`sticky z-20 ${tabBar ? 'bottom-[calc(60px+env(safe-area-inset-bottom))] lg:bottom-0' : 'bottom-0'} flex items-center justify-between gap-3 rounded-b-[22px] border-t border-line bg-white/95 px-4 py-3 backdrop-blur sm:px-8 sm:py-4`}>
            {stepIndex === 0 ? <button type="button" className="btn btn-outline" disabled><ArrowLeft />Previous</button> : <Link className="btn btn-outline" to={`/demo?guide=${selected}&step=${stepIndex}`}><ArrowLeft />Previous</Link>}
            <span className="text-sm font-bold text-muted" aria-hidden="true">{stepIndex + 1} / {guide.steps.length}</span>
            {last ? <Link className="btn btn-accent" to={guide.destination}>Get Started<ArrowRight /></Link> : <Link className="btn btn-primary" to={`/demo?guide=${selected}&step=${stepIndex + 2}`}>Next<ArrowRight /></Link>}
          </div>
        </section>
      </div>
      {zoom && <Modal title={step.title} description="Scroll sideways or down to see the enlarged picture. The green outline marks the control." variant="wide" onClose={() => setZoom(false)}><div className="overflow-auto rounded-xl"><img src={image} alt={imageAlt} className="max-w-none" style={{ width: '100%', minWidth: 720 }} /></div></Modal>}
    </div>
  );
}

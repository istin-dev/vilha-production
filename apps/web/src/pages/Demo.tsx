import { ArrowLeft, ArrowRight, Check, CircleHelp, Home, KeyRound, LandPlot, ListPlus, MousePointer2, ZoomIn, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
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
  { id: 'buy-house', title: 'Buy a House', description: 'Find a home and connect with its owner.', icon: Home },
  { id: 'rent-house', title: 'Rent a House', description: 'Find a rental and arrange a viewing.', icon: KeyRound },
  { id: 'buy-land', title: 'Buy a Land', description: 'Explore land and ask the owner for details.', icon: LandPlot },
  { id: 'list', title: 'List a Property', description: 'Show your property to buyers or tenants.', icon: ListPlus },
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
  useEffect(() => {
    const selection = `${selected}:${stepIndex}`;
    setZoom(false);
    if (previousSelection.current !== selection) stepHeading.current?.focus({ preventScroll: true });
    previousSelection.current = selection;
  }, [selected, stepIndex]);

  if (!guide || !step) {
    const isListing = selected === 'list';
    return (
      <div className="container-x py-10 sm:py-16">
        <div className="mx-auto max-w-4xl">
          {isListing && <Link to="/demo" className="btn btn-ghost mb-7"><ArrowLeft />All options</Link>}
          <div className="max-w-2xl">
            <p className="eyebrow">Vilha demo · A little guidance, every step</p>
            <h1 className="mt-4 text-3xl font-extrabold sm:text-5xl">{isListing ? 'What would you like to list?' : 'What would you like to do?'}</h1>
            <p className="mt-5 text-lg leading-relaxed text-muted">{isListing ? 'Choose your property type. We’ll show you how to create the right listing.' : 'New to Vilha? You’re in the right place. Pick an option and we’ll walk you through it with pictures and simple instructions.'}</p>
          </div>
          <div className={`mt-9 grid gap-4 ${isListing ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
            {(isListing ? [
              { id: 'list-sale', title: 'House for sale', description: 'Find a buyer for your house.', icon: Home },
              { id: 'list-rent', title: 'House for rent', description: 'Find a tenant for your house.', icon: KeyRound },
              { id: 'list-land', title: 'Land', description: 'List your land for sale.', icon: LandPlot },
            ] : choices).map(({ id, title, description, icon: Icon }) => (
              <Link key={id} to={`/demo?guide=${id}`} className="group flex flex-col items-start rounded-[22px] border border-line bg-white p-6 shadow-[var(--shadow-card)] transition-colors hover:border-brand sm:p-7">
                <span className="grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand-strong"><Icon className="size-7" aria-hidden="true" /></span>
                <span className="mt-5 text-xl font-bold text-ink">{title}</span>
                <span className="mt-2 flex-1 text-base leading-relaxed text-muted">{description}</span>
                <span className="mt-6 flex min-h-11 items-center gap-2 font-bold text-brand-strong">{id === 'list' ? 'Choose property type' : 'Show me how'}<ArrowRight className="size-5 transition-transform group-hover:translate-x-1" aria-hidden="true" /></span>
              </Link>
            ))}
          </div>
          <p className="mt-7 flex items-start gap-3 text-sm leading-relaxed text-muted"><CircleHelp className="mt-0.5 size-5 shrink-0 text-brand-strong" aria-hidden="true" />Go at your own pace. No sign-in needed for the demo, and you can repeat any step.</p>
        </div>
      </div>
    );
  }

  const image = `/demo/${step.image}.jpg`;
  const imageAlt = `Vilha example screen: ${step.title}. The green outline highlights ${step.click}.`;
  return (
    <div className="container-x py-7 sm:py-10">
      <div className="mx-auto max-w-5xl">
        <Link to={selected.startsWith('list-') ? '/demo?guide=list' : '/demo'} className="btn btn-ghost -ml-4"><ArrowLeft />{selected.startsWith('list-') ? 'Change property type' : 'All options'}</Link>
        <div className="mt-5 flex items-center gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-strong"><guide.icon className="size-6" aria-hidden="true" /></span>
          <div><p className="eyebrow">Your visual guide</p><h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">{guide.title}</h1></div>
        </div>
        <div className="mt-7 flex items-center justify-between text-sm font-semibold text-muted"><p role="status" aria-live="polite">Step {stepIndex + 1} of {guide.steps.length}</p><span>Take your time</span></div>
        <nav aria-label="Guide progress" className="mt-3 flex gap-2">
          {guide.steps.map((item, index) => (
            <Link key={item.title} to={`/demo?guide=${selected}&step=${index + 1}`} aria-label={`Step ${index + 1}: ${item.title}`} aria-current={index === stepIndex ? 'step' : undefined} className="flex min-h-11 flex-1 items-center">
              <span className={`h-2 w-full rounded-full ${index <= stepIndex ? 'bg-brand-strong' : 'bg-line'}`} />
            </Link>
          ))}
        </nav>
        <section className="mt-3 overflow-hidden rounded-[22px] border border-line bg-white shadow-[var(--shadow-card)]" aria-labelledby="demo-step-title">
          <div className="p-5 sm:p-8">
            <h2 id="demo-step-title" ref={stepHeading} tabIndex={-1} className="text-2xl font-extrabold outline-none sm:text-3xl">{step.title}</h2>
            <p className="mt-4 max-w-3xl text-lg leading-relaxed text-muted">{step.instructions}</p>
            <p className="mt-5 inline-flex items-center gap-2 rounded-xl bg-brand-soft px-4 py-3 font-semibold text-brand-strong"><MousePointer2 className="size-5 shrink-0" aria-hidden="true" />Look for: {step.click}</p>
          </div>
          <figure className="border-y border-line bg-canvas p-3 sm:p-6">
            <button type="button" onClick={() => setZoom(true)} className="group block w-full rounded-xl border border-line bg-white p-2" aria-label={`Enlarge screenshot: ${step.title}`}>
              <img key={image} src={image} alt={imageAlt} className="mx-auto max-h-[500px] w-auto rounded-lg object-contain" />
              <span className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-brand-strong"><ZoomIn className="size-5" aria-hidden="true" />Enlarge picture</span>
            </button>
            <figcaption className="mt-3 text-center text-sm leading-relaxed text-muted">Example from Vilha. The green outline shows where to click. On a phone, the layout may look different.</figcaption>
          </figure>
          <div className="p-5 sm:p-8">
            <p className="flex items-start gap-3 text-base leading-relaxed text-muted"><CircleHelp className="mt-1 size-5 shrink-0 text-brand-strong" aria-hidden="true" /><span>{step.tip}</span></p>
            {last && <p className="mt-6 flex items-center gap-2 font-semibold text-brand-strong"><Check className="size-5 shrink-0" aria-hidden="true" />You’re ready. Get Started opens {selected.startsWith('list-') ? 'the listing form (sign-in required).' : 'the matching property search.'}</p>}
            <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
              {stepIndex === 0 ? <button type="button" className="btn btn-outline btn-lg" disabled><ArrowLeft />Previous</button> : <Link className="btn btn-outline btn-lg" to={`/demo?guide=${selected}&step=${stepIndex}`}><ArrowLeft />Previous</Link>}
              {last ? <Link className="btn btn-accent btn-lg" to={guide.destination}>Get Started<ArrowRight /></Link> : <Link className="btn btn-primary btn-lg" to={`/demo?guide=${selected}&step=${stepIndex + 2}`}>Next<ArrowRight /></Link>}
            </div>
          </div>
        </section>
        <p className="mt-5 text-center text-sm leading-relaxed text-muted">This is a picture guide. Use Next to learn; use Get Started at the end to begin on Vilha.</p>
        {zoom && <Modal title={step.title} description="Scroll sideways or down to see the enlarged picture. The green outline marks the control." variant="wide" onClose={() => setZoom(false)}><div className="overflow-auto rounded-xl"><img src={image} alt={imageAlt} className="max-w-none" style={{ width: '100%', minWidth: 720 }} /></div></Modal>}
      </div>
    </div>
  );
}

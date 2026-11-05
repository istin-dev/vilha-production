import { ArrowUp, CheckCircle2, FileText, Mail, Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePageMeta } from '../lib/hooks';
import { business, policies, policyUpdated, type PolicyKind } from '../lib/policies';

/** Plain-English key points. They only restate the policy text below; the full text applies. */
const inShort: Record<PolicyKind, string[]> = {
  about: [
    'Vilha lists houses for rent, houses for sale and land for sale in Villupuram district, posted by owners.',
    'Browsing is free. Credits unlock a property’s full details, photos and the owner’s contact.',
    'You pay Vilha only for this digital service, never the property price, rent or deposit.',
  ],
  privacy: [
    'We collect only what we need to run your account, listings, enquiries and payments.',
    'We never sell your personal data or store your password, card number or UPI PIN.',
    'Exact property addresses stay private to the owner and the Vilha team.',
    'Email us from your registered address to see, correct or delete your data.',
  ],
  terms: [
    'You must be 18 or older and give accurate information.',
    'Vilha connects people with owners. We don’t check legal ownership. Always visit and verify before paying anyone.',
    'Credit packs are one-time payments with no automatic renewal. Prices include taxes.',
    'Use owner contacts only for genuine property enquiries.',
  ],
  refund: [
    'Unused credit pack? Ask for a refund within 7 days of purchase.',
    'Charged twice, or paid but no credits within 24 hours? Contact us for a fix or refund.',
    'Approved refunds start within 5 business days to your original payment method.',
    'Never share OTPs, UPI PINs or card details with anyone, including us.',
  ],
  delivery: [
    'Everything is digital. Nothing is shipped.',
    'Credits normally appear in your account within a few minutes of a confirmed payment.',
    'No credits after 24 hours? Contact support with your order reference.',
  ],
};

const anchor = (heading: string) => heading.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

export function Legal({ kind }: { kind: PolicyKind }) {
  const page = policies[kind];
  usePageMeta(page.title, page.summary);
  return (
    <div className="pb-16">
      <section className="border-b border-line bg-white">
        <div className="container-x py-10 sm:py-14">
          <div className="mx-auto max-w-3xl">
            <p className="eyebrow"><FileText />{kind === 'about' ? 'Our service' : 'Policies & support'}</p>
            <h1 className="mt-3 text-[2rem] font-extrabold leading-tight sm:text-5xl">{page.title}</h1>
            <p className="mt-3 text-[17px] text-muted">{page.summary}</p>
            <p className="mt-2 text-sm text-muted">Last updated {policyUpdated}.</p>
            <nav className="scrollbar-none -mx-4 mt-7 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0" aria-label="About and policy pages">
              {(Object.keys(policies) as PolicyKind[]).map((item) => (
                <Link key={item} to={`/${item}`} aria-current={item === kind ? 'page' : undefined} className="shrink-0 rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-muted hover:border-ink hover:text-ink aria-[current=page]:border-ink aria-[current=page]:bg-ink aria-[current=page]:text-white">{policies[item].title}</Link>
              ))}
            </nav>
          </div>
        </div>
      </section>

      <div className="container-x mt-8">
        <div className="mx-auto max-w-3xl">
          <section className="rounded-[22px] border border-brand/30 bg-brand-soft/60 p-6 sm:p-7" aria-labelledby="in-short">
            <h2 id="in-short" className="text-lg font-bold text-ink">In short</h2>
            <ul className="mt-4 space-y-3">
              {inShort[kind].map((point) => (
                <li key={point} className="flex gap-3 text-[15.5px] leading-relaxed text-ink"><CheckCircle2 className="mt-0.5 size-5 shrink-0 text-brand-strong" aria-hidden="true" />{point}</li>
              ))}
            </ul>
            <p className="mt-4 text-sm text-muted">This summary is for convenience. The full text below applies.</p>
          </section>

          <nav className="mt-8 rounded-[22px] border border-line bg-white p-6" aria-labelledby="contents">
            <h2 id="contents" className="text-sm font-bold uppercase tracking-[0.12em] text-muted">Contents</h2>
            <ol className="mt-3 grid gap-x-6 gap-y-2 text-[15px] sm:grid-cols-2">
              {page.sections.map((section, index) => (
                <li key={section.heading}><a href={`#${anchor(section.heading)}`} className="font-semibold text-ink hover:text-brand-strong">{index + 1}. {section.heading}</a></li>
              ))}
            </ol>
          </nav>

          <article className="prose-v mt-8 rounded-[22px] border border-line bg-white p-6 sm:p-10">
            {business.legalName && <section><h2 className="!mt-0">Business details</h2><p>Operated by {business.legalName}, an individual proprietor trading as Vilha.</p><p>{business.address}</p>{business.grievanceName && <p>Grievance contact: {business.grievanceName}. Email: {business.email}. Phone: {business.phone}.</p>}</section>}
            {page.sections.map((section, index) => (
              <section key={section.heading} id={anchor(section.heading)} className="scroll-mt-24">
                <h2 className={index === 0 && !business.legalName ? '!mt-0' : ''}>{index + 1}. {section.heading}</h2>
                <p>{section.text}</p>
              </section>
            ))}
          </article>

          <section className="mt-8 rounded-[22px] bg-ink p-6 text-white sm:p-8" aria-labelledby="need-help">
            <h2 id="need-help" className="text-xl font-bold text-white">Questions about this page?</h2>
            <p className="mt-2 text-white/75">{business.hours}. Include your registered email and any order or listing reference.</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <a className="btn bg-white text-ink hover:bg-white/90" href={`mailto:${business.email}`}><Mail />{business.email}</a>
              <a className="btn bg-white/10 text-white hover:bg-white/20" href={`tel:${business.phone.replace(/\s/g, '')}`}><Phone />{business.phone}</a>
              <Link to="/contact" className="btn bg-white/10 text-white hover:bg-white/20">Help & contact</Link>
            </div>
          </section>
          <p className="mt-6 text-center"><a href="#main" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink"><ArrowUp className="size-4" />Back to top</a></p>
        </div>
      </div>
    </div>
  );
}

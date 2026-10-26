import { FileText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePageMeta } from '../lib/hooks';
import { business, policies, policyUpdated, type PolicyKind } from '../lib/policies';

export function Legal({ kind }: { kind: PolicyKind }) {
  const page = policies[kind];
  usePageMeta(page.title, page.summary);
  return (
    <div className="container-x py-12 sm:py-16">
      <div className="mx-auto max-w-3xl">
        <p className="eyebrow"><FileText />{kind === 'about' ? 'Our service' : 'Policies & support'}</p>
        <h1 className="mt-3 text-4xl font-extrabold sm:text-5xl">{page.title}</h1>
        <p className="mt-3 text-muted">{page.summary}</p>
        <p className="mt-2 text-sm text-muted">Last updated {policyUpdated}.</p>
        <nav className="mt-8 flex flex-wrap gap-2" aria-label="About and policy pages">
          {(Object.keys(policies) as PolicyKind[]).map((item) => (
            <Link key={item} to={`/${item}`} aria-current={item === kind ? 'page' : undefined} className="rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-muted aria-[current=page]:border-ink aria-[current=page]:bg-ink aria-[current=page]:text-white">{policies[item].title}</Link>
          ))}
        </nav>
        <article className="prose-v mt-8 rounded-[22px] border border-line bg-white p-6 sm:p-10">
          {business.legalName && <section><h2 className="!mt-0">Business details</h2><p>Operated by {business.legalName}, an individual proprietor trading as Vilha.</p><p>{business.address}</p>{business.grievanceName && <p>Grievance contact: {business.grievanceName}. Email: {business.email}. Phone: {business.phone}.</p>}</section>}
          {page.sections.map((section, index) => (
            <section key={section.heading}>
              <h2 className={index === 0 && !business.legalName ? '!mt-0' : ''}>{index + 1}. {section.heading}</h2>
              <p>{section.text}</p>
            </section>
          ))}
        </article>
        <p className="mt-6 text-sm text-muted">Support: <a className="link" href={`mailto:${business.email}`}>{business.email}</a>. <Link to="/contact" className="link">Contact us</Link> or <Link to="/plans" className="link">view plan prices</Link>.</p>
      </div>
    </div>
  );
}

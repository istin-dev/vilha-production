import { CheckCircle2, Clock, Mail, MapPin, MessageCircle, Phone, Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { Turnstile, turnstileEnabled } from '../components/Turnstile';
import { Notice } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useConfig, usePageMeta } from '../lib/hooks';
import { business } from '../lib/policies';

export const SUPPORT_EMAIL = business.email;
export const SUPPORT_PHONE = business.phone;
/** Opens WhatsApp (app or web) with a ready-to-send message to Vilha support. */
export const SUPPORT_WHATSAPP_URL = `https://wa.me/${SUPPORT_PHONE.replace(/\D/g, '')}?text=${encodeURIComponent('Hi Vilha, I need help with ')}`;

const topics = [
  ['GENERAL', 'General question'],
  ['LISTING', 'Help with a listing'],
  ['ACCOUNT', 'Account or sign-in'],
  ['PAYMENT', 'Payment or refund'],
  ['REPORT', 'Report a suspicious listing'],
] as const;

export function Contact() {
  const { profile, token } = useAuth();
  const { district } = useConfig();
  usePageMeta('Contact us', 'Get help with listings, accounts and payments on Vilha.');
  const [form, setForm] = useState({ name: profile?.name || '', email: profile?.email || '', phone: '', topic: 'GENERAL', message: '' });
  const [captcha, setCaptcha] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (turnstileEnabled && !captcha) return setError('Please complete the verification check.');
    setBusy(true);
    try {
      const sessionUsable=profile&&(!profile.adminMfaRequired||profile.mfaAuthenticated);
      await api('/v1/contact', { method: 'POST', body: JSON.stringify({ ...form, phone: form.phone || undefined, turnstileToken: captcha || undefined }) }, sessionUsable?await token():undefined);
      setSent(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container-x py-12 sm:py-16">
      <div className="grid gap-10 lg:grid-cols-[1fr_1.2fr] lg:gap-16">
        <div>
          <p className="eyebrow">Help & support</p>
          <h1 className="mt-3 text-4xl font-extrabold sm:text-5xl">How can we help?</h1>
          <p className="mt-4 text-[17px] leading-relaxed text-muted">Questions about a listing, your account or a payment? Chat with us on WhatsApp for the quickest reply, or send us a message.</p>
          <a href={SUPPORT_WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="btn btn-lg mt-6 w-full bg-[#167c40] text-white hover:bg-[#12672f] sm:w-auto">
            <MessageCircle />Chat on WhatsApp
          </a>
          <p className="mt-2 text-sm text-muted">Opens WhatsApp with {SUPPORT_PHONE}. Monday – Saturday, 9:00 AM – 6:00 PM IST.</p>
          <ul className="mt-8 space-y-4">
            <li className="flex gap-4"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-strong"><Mail className="size-5" /></span><div><p className="text-sm text-muted">Email</p><a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-ink hover:underline">{SUPPORT_EMAIL}</a></div></li>
            <li className="flex gap-4"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-strong"><Phone className="size-5" /></span><div><p className="text-sm text-muted">Phone</p><a href={`tel:${SUPPORT_PHONE.replaceAll(' ', '')}`} className="font-semibold text-ink hover:underline">{SUPPORT_PHONE}</a></div></li>
            <li className="flex gap-4"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-strong"><Clock className="size-5" /></span><div><p className="text-sm text-muted">Hours</p><p className="font-semibold">Monday – Saturday, 9:00 AM – 6:00 PM IST</p></div></li>
            <li className="flex gap-4"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-strong"><MapPin className="size-5" /></span><div><p className="text-sm text-muted">Service area</p><p className="font-semibold">{district} district, Tamil Nadu</p></div></li>
          </ul>
          {business.legalName && <section className="mt-6 rounded-2xl border border-line bg-white p-5"><h2 className="font-bold">Business details</h2><p className="mt-2">{business.legalName}, trading as Vilha</p><p className="mt-1 text-sm text-muted">{business.address}</p>{business.grievanceName && <p className="mt-3 text-sm">Grievance contact: {business.grievanceName}, <a className="link" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></p>}</section>}
          <section id="grievance" className="mt-6 scroll-mt-24">
            <h2 className="font-bold">Grievance & complaints</h2>
            <p className="mt-2 text-sm text-muted">For complaints, include your account email and any order or listing reference. We aim to acknowledge requests within two business days and respond within seven business days, or explain any additional time needed.</p>
          </section>
          <nav className="mt-4 flex flex-wrap gap-3 text-sm" aria-label="Support policies"><Link to="/refund" className="link">Refund & cancellation</Link><Link to="/delivery" className="link">Service delivery</Link><Link to="/privacy" className="link">Privacy</Link></nav>
          <Notice tone="warning" className="mt-8">Never share OTPs, UPI PINs or card details with anyone claiming to be from Vilha. To report a suspicious listing, choose “Report a suspicious listing” in the form.</Notice>
        </div>

        <div className="panel !p-6 sm:!p-8">
          {sent ? (
            <div className="flex flex-col items-center py-10 text-center">
              <span className="grid size-14 place-items-center rounded-2xl bg-success-soft text-success"><CheckCircle2 className="size-7" /></span>
              <h2 className="mt-4 text-2xl font-bold">Message sent</h2>
              <p className="mt-2 max-w-sm text-muted">Thanks, {form.name.split(' ')[0]}. We’ll reply to {form.email} as soon as we can.</p>
              <Link to="/properties" className="btn btn-primary mt-6">Browse properties</Link>
            </div>
          ) : (
            <form onSubmit={submit} className="grid gap-5 sm:grid-cols-2">
              <h2 className="text-xl font-bold sm:col-span-2">Send us a message</h2>
              {error && <Notice tone="error" className="sm:col-span-2">{error}</Notice>}
              <label><span className="label">Your name *</span><input className="field" required minLength={2} maxLength={120} autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
              <label><span className="label">Email *</span><input className="field" type="email" required maxLength={254} autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
              <label><span className="label">Phone (optional)</span><input className="field" inputMode="tel" maxLength={15} autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/[^0-9+ -]/g, '') })} /></label>
              <label>
                <span className="label">Topic</span>
                <select className="field" value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })}>{topics.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
              </label>
              <label className="sm:col-span-2">
                <span className="label">Message *</span>
                <textarea className="field !min-h-36" required minLength={10} maxLength={3000} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Include the property link or payment reference if your message is about one." />
              </label>
              <div className="sm:col-span-2"><Turnstile onToken={setCaptcha} /></div>
              <div className="flex flex-col gap-3 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted">We use your details to respond, resolve your request and maintain support records. See our <Link to="/privacy" className="link">privacy policy</Link>. Prefer WhatsApp? <a href={SUPPORT_WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="link">Chat with us</a>.</p>
                <button className="btn btn-primary" disabled={busy}>{busy ? <span className="spinner" /> : <Send />}Send message</button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

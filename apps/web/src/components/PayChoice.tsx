import { ArrowLeft, CreditCard, Smartphone } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { money } from '../lib/format';
import type { Plan } from '../types';
import { Modal } from './ui';

/** True on laptops and desktops, where the payment provider may not offer UPI. */
export const isDesktopBrowser = () => {
  if (typeof navigator === 'undefined') return false;
  if (/android|iphone|ipad|ipod|mobile|tablet|silk|kindle/i.test(navigator.userAgent)) return false;
  // Phones in "Desktop site" mode send a desktop user agent: a touch-only screen still means a phone or tablet.
  return !(window.matchMedia?.('(pointer: coarse)').matches && !window.matchMedia?.('(any-pointer: fine)').matches);
};

/**
 * Desktop only: ask how the customer wants to pay before opening checkout.
 * "UPI" shows a QR code that opens this plan on the customer's phone, where UPI apps work.
 * The QR is a plain link to the Plans page: it does not sign anyone in or carry any secret.
 */
export function PayChoice({ plan, email, listingLink, onCard, onClose }: { plan: Pick<Plan, 'id' | 'name' | 'priceMinor'>; email?: string | null; listingLink?: string; onCard: () => void; onClose: () => void }) {
  const [step, setStep] = useState<'choose' | 'phone'>('choose');
  const [qr, setQr] = useState('');
  const link = listingLink ?? `${window.location.origin}/plans?plan=${encodeURIComponent(plan.id)}`;
  useEffect(() => {
    if (step !== 'phone') return;
    let alive = true;
    QRCode.toDataURL(link, { margin: 1, width: 240, errorCorrectionLevel: 'M' }).then((url) => { if (alive) setQr(url); }).catch(() => setQr(''));
    return () => { alive = false; };
  }, [step, link]);

  return (
    <Modal title={step === 'choose' ? `How would you like to pay ${money(plan.priceMinor)}?` : 'Pay with UPI on your phone'} description={step === 'choose' ? `${plan.name} · taxes included` : undefined} onClose={onClose}>
      {step === 'choose' ? (
        <div className="grid gap-3">
          <button type="button" className="flex items-center gap-4 rounded-2xl border-2 border-line p-4 text-left hover:border-ink" onClick={() => setStep('phone')}>
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-strong"><Smartphone className="size-5" /></span>
            <span><span className="block font-bold">UPI: GPay, PhonePe, Paytm</span><span className="text-sm text-muted">Scan a QR code and pay on your phone</span></span>
          </button>
          <button type="button" className="flex items-center gap-4 rounded-2xl border-2 border-line p-4 text-left hover:border-ink" onClick={onCard}>
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-strong"><CreditCard className="size-5" /></span>
            <span><span className="block font-bold">Card or net banking</span><span className="text-sm text-muted">Pay on this computer</span></span>
          </button>
        </div>
      ) : (
        <div className="grid gap-4">
          <div className="mx-auto grid size-[252px] place-items-center rounded-2xl border border-line bg-white p-1.5">
            {qr ? <img src={qr} width={240} height={240} alt={`QR code that opens the ${plan.name} on vilha.in`} /> : <span className="spinner" />}
          </div>
          <ol className="grid gap-2 text-[15px]">
            <li><b>1.</b> Scan this QR code with your phone camera.</li>
            <li><b>2.</b> Sign in on your phone{email ? <> with <b className="break-all">{email}</b></> : ''}.</li>
            <li><b>3.</b> {listingLink ? <>Tap <b>Pay {money(plan.priceMinor)} &amp; submit</b> and pay with any UPI app.</> : <>Tap <b>Get {plan.name}</b> and pay with any UPI app.</>}</li>
          </ol>
          {listingLink
            ? <p className="help !mt-0">Your listing opens on your phone and is submitted there after payment, so there is nothing more to do on this computer.</p>
            : <p className="help !mt-0">Credits are added to your account, so you can use them here on your computer too. Tap <b>Refresh credits</b> after paying.</p>}
          <p className="break-all text-center text-xs text-subtle">{link}</p>
          <button type="button" className="btn btn-ghost btn-sm justify-self-start" onClick={() => setStep('choose')}><ArrowLeft />Other payment options</button>
        </div>
      )}
    </Modal>
  );
}

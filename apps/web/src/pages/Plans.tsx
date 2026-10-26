import { paymentAvailability } from '../lib/policies';
import { Building2, Check, CheckCircle2, Clock, ShieldCheck, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { CardSkeletonGrid, ErrorState, Modal, Notice } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { CreditBalance } from '../components/CreditBalance';
import { date, money } from '../lib/format';
import { useConfig, usePageMeta } from '../lib/hooks';
import type { Plan } from '../types';

type Order = { orderId: string; amount: number; currency: string; keyId: string; provider?:'RAZORPAY' } | {provider:'CASHFREE';orderId:string;amount:number;currency:string;paymentSessionId:string;mode:'sandbox'|'production'};
type Status = { kind: 'idle' } | { kind: 'waiting'; plan: string } | { kind: 'active'; owner: boolean; expiresAt: string | null } | {kind:'expired';expiresAt:string} | { kind: 'pending'; message: string } | { kind: 'error'; message: string };

declare global {
  interface Window { Razorpay?: new (options: Record<string, unknown>) => { open: () => void; on: (event: string, handler: (response: { error?: { description?: string } }) => void) => void } }
  interface Window { Cashfree?: (options:{mode:'sandbox'|'production'})=>{checkout:(options:{paymentSessionId:string;redirectTarget:'_modal'})=>Promise<{error?:{message?:string};paymentDetails?:unknown}|undefined>} }
}

let cashfreeLoader:Promise<void>|null=null;
function loadCashfree(){
  if(window.Cashfree)return Promise.resolve();
  cashfreeLoader??=new Promise<void>((resolve,reject)=>{
    const script=document.createElement('script');script.src='https://sdk.cashfree.com/js/v3/cashfree.js';script.async=true;
    script.onload=()=>resolve();script.onerror=()=>{script.remove();cashfreeLoader=null;reject(new Error('Secure checkout could not load. Please try again.'));};document.head.appendChild(script);
  });return cashfreeLoader;
}

function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Secure checkout could not load. Check your connection and try again.'));
    document.head.appendChild(script);
  });
}

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

export function Plans() {
  const { user, profile, token, access, accessLoading, refreshAccess,refresh } = useAuth();
  // Until we know whether the member has a plan, show placeholders rather than buy buttons.
  const waitingForAccess = accessLoading && !access;
  const { paymentsEnabled,paymentProvider, initialPropertyCredits=4,freePropertyCount=0 } = useConfig();

  const navigate = useNavigate();
  const location = useLocation();
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [phonePlan,setPhonePlan]=useState<Plan|null>(null),[phone,setPhone]=useState(''),[phoneError,setPhoneError]=useState('');
  const [pendingOrder,setPendingOrder]=useState<{id:string;owner:boolean}|null>(null);
  const resumed=useRef('');
  const returnOrder=new URLSearchParams(location.search).get('cashfree_order_id');
  usePageMeta('Plans', 'Browse properties free. Compare tax-inclusive property credit packs and credit validity on Vilha.');

  const load = useCallback(() => {
    setError('');
    api<Plan[]>('/v1/plans').then(setPlans).catch((err) => setError(errorMessage(err)));
  }, []);
  useEffect(load, [load]);
  // Refresh the plan summary once a purchase is confirmed.
  useEffect(() => {
    if (status.kind === 'active') void refreshAccess();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.kind]);

  /** The server verifies provider status; browser checkout messages never grant credits. */
  const confirm = async (orderId: string, owner: boolean) => {
    setPendingOrder({id:orderId,owner});setStatus({kind:'waiting',plan:'credit pack'});
    for (let attempt = 0; attempt < 20; attempt++) {
      await wait(attempt < 5 ? 1500 : 3000);
      try {
        const result = await api<{ status: string; active: boolean; expiresAt: string | null;owner?:boolean }>(`/v1/payments/${encodeURIComponent(orderId)}/status`, {}, await token());
        if (result.active) return setStatus({ kind: 'active', owner:result.owner??owner, expiresAt: result.expiresAt });
        if(result.status==='CAPTURED'&&result.expiresAt&&result.expiresAt<=new Date().toISOString())return setStatus({kind:'expired',expiresAt:result.expiresAt});
        if (result.status === 'FAILED') return setStatus({ kind: 'error', message: 'The payment was not completed. If your account was debited, check your payment status or contact support before trying again.' });
        if (result.status === 'REFUNDED')return setStatus({kind:'error',message:'This payment has been refunded. Check your dashboard or contact support for details.'});
      } catch { /* keep polling */ }
    }
    setStatus({ kind: 'pending', message: 'Your payment is awaiting confirmation from the payment provider. It usually activates within a few minutes — refresh this page or check your dashboard shortly.' });
  };

  useEffect(()=>{
    if(!returnOrder||!user||accessLoading||resumed.current===returnOrder)return;
    resumed.current=returnOrder;void confirm(returnOrder,false);
    // The return URL only triggers a server status check, never order creation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[returnOrder,user,accessLoading]);

  const buy = async (plan: Plan) => {
    if (!paymentsEnabled) return;
    if (!user) return navigate('/login', { state: { from: location.pathname } });
    if(paymentProvider==='CASHFREE'&&!/^[6-9]\d{9}$/.test(profile?.phone||'')){setPhone('');setPhoneError('');setPhonePlan(plan);return;}
    await beginCheckout(plan);
  };

  const beginCheckout=async(plan:Plan)=>{
    setBusy(plan.id);
    setStatus({ kind: 'idle' });
    try {
      const order = await api<Order>('/v1/payments/order', { method: 'POST', body: JSON.stringify({ planId: plan.id }) }, await token());
      if(order.provider==='CASHFREE'){
        setPendingOrder({id:order.orderId,owner:plan.audience==='OWNER'});
        await loadCashfree();if(!window.Cashfree)throw new Error('Secure checkout is unavailable.');
        const result=await window.Cashfree({mode:order.mode}).checkout({paymentSessionId:order.paymentSessionId,redirectTarget:'_modal'});
        setBusy('');
        if(result?.error){setStatus({kind:'pending',message:'Checkout was closed or did not finish. Check the payment status before trying again if your account was debited.'});return;}
        await confirm(order.orderId,plan.audience==='OWNER');return;
      }
      await loadCheckout();
      if (!window.Razorpay) throw new Error('Secure checkout is unavailable.');
      const checkout = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        order_id: order.orderId,
        name: 'Vilha',
        description: plan.audience === 'OWNER' ? `${plan.name} - ${plan.listingAllowance} listings` : `${plan.name} - ${plan.creditLimit} property credits, ${plan.durationDays*24} hours`,
        prefill: { name: profile?.name, email: profile?.email, contact: profile?.phone ? `+91${profile.phone}` : undefined },
        theme: { color: '#150f3b' },
        modal: { ondismiss: () => setBusy('') },
        handler: async (response: Record<string, string>) => {
          setStatus({ kind: 'waiting', plan: plan.name });
          setBusy('');
          try {
            await api('/v1/payments/verify', { method: 'POST', body: JSON.stringify(response) }, await token());
          } catch (err) {
            setStatus({ kind: 'error', message: errorMessage(err) });
            return;
          }
          await confirm(order.orderId, plan.audience === 'OWNER');
        },
      });
      checkout.on('payment.failed', (response) => {
        setBusy('');
        setStatus({ kind: 'error', message: response.error?.description || 'The payment did not go through. You can try again.' });
      });
      checkout.open();
    } catch (err) {
      setBusy('');
      setStatus({ kind: 'error', message: errorMessage(err) });
    }
  };

  const customerPlans = (plans ?? []).filter((p) => p.audience === 'CUSTOMER');
  const ownerPlans = (plans ?? []).filter((p) => p.audience === 'OWNER');
  const paid = customerPlans.filter((p) => p.priceMinor > 0);
  const popular = paid.length >= 3 ? paid[1]!.id : paid[0]?.id;

  const planCard = (plan: Plan) => {
    const isFree = plan.priceMinor === 0;
    const isOwnerPlan = plan.audience === 'OWNER';
    const isCurrent = false;
    // While an unlimited plan is active, other access plans can be bought only after it ends.
    const blockedByActive = false;
    const highlight = isCurrent || plan.id===popular;
    const perDay = !isFree && plan.durationDays > 0 ? Math.round(plan.priceMinor / plan.durationDays) : 0;
    const features = isFree
      ? [`FREE properties use no credits`, 'Save properties to your shortlist', 'List your own property free']
      : isOwnerPlan
        ? [`${plan.listingAllowance} more active listings`, 'Same review and publishing', `Valid for ${plan.durationDays} days, no auto-renew`]
        : [`${plan.creditLimit} property credits`, 'Unlock individual properties', 'Photos and contact details for each unlocked property', `Unused credits valid for ${plan.durationDays*24} hours from payment`, 'No repeat charge while access is unlocked'];
    return (
      <section key={plan.id} className={`relative flex flex-col rounded-[22px] border bg-white p-6 ${isCurrent ? 'border-success ring-2 ring-success/30 shadow-[var(--shadow-lift)]' : highlight ? 'border-ink shadow-[var(--shadow-lift)]' : 'border-line'}`}>
        {isCurrent ? <span className="badge absolute -top-3 left-6 bg-success text-white"><CheckCircle2 />Your plan</span> : highlight && <span className="badge badge-dark absolute -top-3 left-6">Most popular</span>}
        <h3 className="text-lg font-bold">{plan.name}</h3>
        <p className="mt-4 text-[2.2rem] font-extrabold leading-none tracking-tight">{isFree ? 'Free' : money(plan.priceMinor)}</p>
        <p className="mt-2 text-sm text-muted">{isFree ? 'Included with every account' : `${plan.durationDays*24} hours - taxes included`}</p>
        {plan.description && !isFree && <p className="mt-3 text-sm text-muted">{plan.description}</p>}
        <ul className="mt-6 flex-1 space-y-3 text-[15px]">
          {features.map((feature) => <li key={feature} className="flex gap-2.5"><Check className="mt-0.5 size-[18px] shrink-0 text-brand-strong" />{feature}</li>)}
        </ul>
        {isFree ? (
          user ? <Link to="/properties?free=true" className="btn btn-outline mt-7">See free properties</Link> : <Link to="/register" className="btn btn-outline mt-7">Create free account</Link>
        ) : isCurrent ? (
          <span className="btn mt-7 cursor-default bg-success-soft text-success" aria-disabled="true"><CheckCircle2 />Active until {'your account'}</span>
        ) : blockedByActive ? (
          <span className="btn btn-outline mt-7 cursor-not-allowed opacity-70" aria-disabled="true" title="You already have an active plan">Use current contacts first</span>
        ) : (
          <button type="button" className={`btn mt-7 ${highlight ? 'btn-accent' : 'btn-primary'}`} disabled={Boolean(busy) || status.kind === 'waiting' || !paymentsEnabled} onClick={() => buy(plan)}>
            {busy === plan.id && <span className="spinner" />}{!paymentsEnabled ? 'Purchases currently unavailable' : user ? `Get ${plan.name}` : 'Sign in to buy'}
          </button>
        )}
      </section>
    );
  };

  return (
    <div className="pb-20">
      {phonePlan&&<Modal title="Mobile number for checkout" description="Cashfree needs your mobile number to process this payment. It will also be saved to your Vilha profile." onClose={()=>{if(!busy)setPhonePlan(null)}}>
        <form onSubmit={async event=>{event.preventDefault();setPhoneError('');if(!/^[6-9]\d{9}$/.test(phone)){setPhoneError('Enter a valid 10-digit Indian mobile number.');return;}setBusy(phonePlan.id);try{await api('/v1/me/profile',{method:'PATCH',body:JSON.stringify({phone})},await token());await refresh();const plan=phonePlan;setPhonePlan(null);await beginCheckout(plan);}catch(error){setPhoneError(errorMessage(error));setBusy('');}}}>
          <label><span className="label">Mobile number</span><input className="field" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} value={phone} onChange={event=>setPhone(event.target.value.replace(/\D/g,''))}/></label>
          {phoneError&&<p role="alert" className="mt-3 text-sm text-danger">{phoneError}</p>}
          <button type="submit" className="btn btn-primary mt-5" disabled={Boolean(busy)}>{busy?'Please wait…':'Continue to secure checkout'}</button>
        </form>
      </Modal>}
      <section className="bg-white">
        <div className="container-x py-14 text-center sm:py-16">
          <p className="eyebrow justify-center"><Sparkles />Plans</p>
          <h1 className="mx-auto mt-3 max-w-2xl text-4xl font-extrabold sm:text-5xl">Find your next home. Unlock the properties you like.</h1>
          <p className="mx-auto mt-4 max-w-xl text-[17px] text-muted">Browse cover photos, prices and amenities for free. Unlock paid properties with credits. Properties labeled FREE never use credits.</p>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-muted">One-time digital information packs for individual property details, additional photos and advertiser contacts. Property sale amounts, rent and deposits are not paid to Vilha.</p>
          <div className="mx-auto mt-6 max-w-2xl text-left"><CreditBalance /></div>
        </div>
      </section>

      <div className="container-x mt-10">
        {status.kind === 'waiting' && <Notice tone="info" className="mb-6"><span className="flex items-center gap-2"><span className="spinner" />Checking your {status.plan} payment…</span></Notice>}
        {status.kind === 'active' && <Notice tone="success" className="mb-6">{status.owner ? 'Your extra listings are ready.' : `Your property credit pack is active${status.expiresAt ? ` until ${date(status.expiresAt)}` : ''}.`} <Link to={status.owner ? '/list-property' : '/properties'} className="link">{status.owner ? 'Add a listing' : 'Start browsing'}</Link></Notice>}
        {status.kind === 'pending' && <Notice tone="warning" className="mb-6">{status.message}</Notice>}
        {status.kind==='expired'&&<Notice tone="info" className="mb-6">This payment was confirmed. Its credit pack expired on {date(status.expiresAt)}. Properties you already unlocked remain available unless access was locked. <Link className="link" to="/dashboard?tab=plan">View your purchases</Link></Notice>}
        {status.kind==='pending'&&pendingOrder&&<button type="button" className="btn btn-outline mb-6" onClick={()=>void confirm(pendingOrder.id,pendingOrder.owner)}>Check payment status</button>}
        {returnOrder&&!user&&<Notice tone="info" className="mb-6">Sign in to the purchasing account to check this payment. <Link className="link" to="/login" state={{from:location.pathname+location.search}}>Sign in</Link></Notice>}
        {status.kind === 'error' && <Notice tone="error" className="mb-6" onDismiss={() => setStatus({ kind: 'idle' })}>{status.message}</Notice>}
        {!paymentsEnabled && plans && <Notice tone="info" className="mb-6">{paymentAvailability} You can browse plan prices and use the free features. No payment is being collected.</Notice>}

        {error ? <div className="rounded-3xl border border-line bg-white"><ErrorState message={error} onRetry={load} /></div> : !plans || waitingForAccess ? <CardSkeletonGrid count={3} /> : (
          <>
            <section className="mb-6 rounded-[22px] border border-line bg-white p-6" aria-label="Free access plan">
              <h2 className="text-lg font-bold">Free access</h2>
              <p className="mt-2 text-3xl font-extrabold">Free</p>
              <p className="mt-3"><strong>{initialPropertyCredits}</strong> initial credits for new accounts</p>
              <p className="mt-2 text-sm text-muted">{freePropertyCount} FREE properties available. Each paid property shows its credit cost before unlocking. No extra charge while property access remains unlocked.</p>
              <Link to="/properties" className="btn btn-outline mt-4">Browse properties</Link>
            </section>
            <h2 className="sr-only">Plans for buyers and tenants</h2>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">{customerPlans.map(planCard)}</div>
            {ownerPlans.length > 0 && (
              <section className="mt-14">
                <p className="eyebrow"><Building2 />For property owners</p>
                <h2 className="mt-2 text-2xl font-extrabold">Need more listings?</h2>
                <p className="mt-1 text-muted">Owner plans add extra active listings on top of your free allowance.</p>
                <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{ownerPlans.map(planCard)}</div>
              </section>
            )}
          </>
        )}

        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {[
            { icon: ShieldCheck, title: 'Payment availability', copy: paymentsEnabled ? 'The displayed price includes applicable taxes. Payments are confirmed by the provider before credits are added.' : paymentAvailability },
            { icon: Clock, title: 'No auto-renewal', copy: 'Credit packs are one-time purchases. Unused credits expire at the displayed time; unlocked properties remain accessible unless manually locked. You are never charged again automatically.' },
            { icon: CheckCircle2, title: 'Verified activation', copy: 'Digital plans activate after successful server confirmation. No physical shipping is involved.' },
          ].map(({ icon: Icon, title, copy }) => (
            <div key={title} className="flex gap-4 rounded-2xl border border-line bg-white p-5">
              <Icon className="mt-0.5 size-6 shrink-0 text-brand-strong" />
              <div><h3 className="font-bold">{title}</h3><p className="mt-1 text-sm text-muted">{copy}</p></div>
            </div>
          ))}
        </div>
        <p className="mt-8 text-center text-sm text-muted">Prices include applicable taxes. Credits unlock individual properties, even when listings share an owner or phone number. Repeat visits cost no credits while a property remains unlocked. Initial credits do not expire. Unused purchased credits expire at the validity shown above; property access remains available unless an administrator locks it again. Unlocking again uses the displayed cost without refunding earlier credits. Property prices, rent and deposits are not collected by Vilha. See our <Link to="/refund" className="link">refund policy</Link> and <Link to="/terms" className="link">terms</Link> and <Link to="/delivery" className="link">service delivery policy</Link>.</p>
      </div>
    </div>
  );
}

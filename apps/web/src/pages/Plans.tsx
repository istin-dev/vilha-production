import { paymentAvailability } from '../lib/policies';
import { Building2, Check, CheckCircle2, Clock, ShieldCheck, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { CardSkeletonGrid, ErrorState, Modal, Notice } from '../components/ui';
import { isDesktopBrowser, PayChoice } from '../components/PayChoice';
import { api, ApiError, errorMessage } from '../lib/api';
import { loadCashfree } from '../lib/checkout';
import { date, money } from '../lib/format';
import { useConfig, usePageMeta } from '../lib/hooks';
import type { Plan } from '../types';

type Order = { orderId: string; amount: number; currency: string; keyId: string; provider?:'RAZORPAY' } | {provider:'CASHFREE';orderId:string;amount:number;currency:string;paymentSessionId:string;mode:'sandbox'|'production'};
type Status = { kind: 'idle' } | { kind: 'waiting'; plan: string } | { kind: 'active'; owner: boolean; expiresAt: string | null } | {kind:'expired';expiresAt:string} | { kind: 'pending'; message: string } | { kind: 'error'; message: string };

declare global {
  interface Window { Razorpay?: new (options: Record<string, unknown>) => { open: () => void; on: (event: string, handler: (response: { error?: { description?: string } }) => void) => void } }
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

type PendingOrder={id:string;owner:boolean;name?:string;createdAt?:string;savedAt?:number};
const pendingKey=(uid:string)=>`vilha-payment-pending:${uid}`;

export function Plans() {
  const { user, profile, token, access, accessLoading, refreshAccess,refresh } = useAuth();
  // Until we know whether the member has a plan, show placeholders rather than buy buttons.
  const waitingForAccess = accessLoading && !access;
  const { paymentsEnabled,paymentProvider,  } = useConfig();

  const navigate = useNavigate();
  const location = useLocation();
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [phonePlan,setPhonePlan]=useState<Plan|null>(null),[phone,setPhone]=useState(''),[phoneError,setPhoneError]=useState('');
  const [pendingOrder,setPendingOrder]=useState<PendingOrder|null>(null);
  // Desktop checkout may not offer UPI, so desktop buyers choose: UPI on their phone (QR) or card/net banking here.
  const [payChoice,setPayChoice]=useState<Plan|null>(null);
  const highlightPlan=new URLSearchParams(location.search).get('plan');
  const checkVersion=useRef(0);
  const identity=useRef(user?.uid);identity.current=user?.uid;
  const resumed=useRef('');
  const returnOrder=new URLSearchParams(location.search).get('cashfree_order_id');
  usePageMeta('Plans', 'Browse properties free. Compare tax-inclusive property credit packs and credit validity on Vilha.');

  const load = useCallback(() => {
    setError('');
    api<Plan[]>('/v1/plans',{cache:'no-store',signal:AbortSignal.timeout(10000)}).then(setPlans).catch((err) => setError(errorMessage(err)));
  }, []);
  useEffect(()=>{
    load();
    const update=()=>{if(document.visibilityState==='visible')load();};
    const timer=window.setInterval(update,30000);window.addEventListener('focus',update);
    return()=>{clearInterval(timer);window.removeEventListener('focus',update);};
  }, [load]);
  // Refresh the plan summary once a purchase is confirmed.
  useEffect(() => {
    if (status.kind === 'active') void refreshAccess();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.kind]);

  const remember=(order:PendingOrder)=>{
    order={...order,savedAt:Date.now()};
    setPendingOrder(order);
    if(user)try{localStorage.setItem(pendingKey(user.uid),JSON.stringify(order));}catch{/* Account history also restores pending orders. */}
  };
  const forget=(id:string)=>{
    setPendingOrder(current=>current?.id===id?null:current);
    if(user)try{const saved=JSON.parse(localStorage.getItem(pendingKey(user.uid))||'null');if(saved?.id===id)localStorage.removeItem(pendingKey(user.uid));}catch{/* Optional cache. */}
  };
  // One bounded check per action. Closing a checkout is never evidence of failed payment.
  const confirm = async (orderId: string, owner: boolean) => {
    if(!user)return;
    const uid=user.uid,version=++checkVersion.current;
    remember({id:orderId,owner});setStatus({kind:'waiting',plan:'credit pack'});
    try {
      const result=await api<{status:string;active:boolean;expiresAt:string|null;owner?:boolean}>(`/v1/payments/${encodeURIComponent(orderId)}/status`,{signal:AbortSignal.timeout(12000)},await token());
      if(identity.current!==uid||version!==checkVersion.current)return;
      if(result.active){forget(orderId);setStatus({kind:'active',owner:result.owner??owner,expiresAt:result.expiresAt});return;}
      if(result.status==='CAPTURED'&&result.expiresAt&&result.expiresAt<=new Date().toISOString()){forget(orderId);setStatus({kind:'expired',expiresAt:result.expiresAt});return;}
      if(result.status==='FAILED'||result.status==='REFUNDED'){
        forget(orderId);setStatus({kind:'error',message:result.status==='REFUNDED'?'This payment was refunded. Contact support if you need help.':'This order has ended without a completed payment. You can choose a pack again. If you were debited, contact support with your order reference.'});return;
      }
      setStatus({kind:'pending',message:'Payment is not confirmed yet. If money was debited, check again before paying again.'});
    }catch(error){
      if(identity.current!==uid||version!==checkVersion.current)return;
      if(error instanceof ApiError&&(error.status===404||error.status===403)){forget(orderId);setStatus({kind:'error',message:error.message});return;}
      setStatus({kind:'pending',message:'We could not confirm this payment right now. Please check again; do not pay again if money was debited.'});
    }
  };

  useEffect(()=>{
    const uid=user?.uid;checkVersion.current++;resumed.current='';
    setPendingOrder(null);setBusy('');setStatus({kind:'idle'});
    if(!uid)return;
    try{
      const saved=JSON.parse(localStorage.getItem(pendingKey(uid))||'null');
      if(saved&&typeof saved.savedAt==='number'&&Date.now()-saved.savedAt<86400000&&typeof saved.id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(saved.id)){
        setPendingOrder({id:saved.id,owner:saved.owner===true});
        setStatus({kind:'pending',message:'You can check your latest payment here.'});
      }
    }catch{/* Ignore invalid local data: the server remains authoritative. */}
    return()=>{checkVersion.current++;};
    // Identity changes clear the previous account's UI; token refreshes must not clear it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[user?.uid]);

  useEffect(()=>{
    if(!returnOrder||!user||accessLoading||resumed.current===returnOrder)return;
    resumed.current=returnOrder;void confirm(returnOrder,false);
    // The return URL only triggers a server status check, never order creation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[returnOrder,user,accessLoading]);

  useEffect(() => {
    if (!highlightPlan || !plans) return;
    const el = document.getElementById(`plan-${highlightPlan}`);
    if (el) window.setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300);
  }, [highlightPlan, plans]);

  const buy = async (plan: Plan, choiceMade = false) => {
    if (!paymentsEnabled) return;
    if (!user) return navigate('/login', { state: { from: location.pathname + location.search } });
    if (paymentProvider === 'CASHFREE' && !choiceMade && isDesktopBrowser()) { setPayChoice(plan); return; }
    if(paymentProvider==='CASHFREE'&&!/^[6-9]\d{9}$/.test(profile?.phone||'')){setPhone('');setPhoneError('');setPhonePlan(plan);return;}
    await beginCheckout(plan);
  };

  const beginCheckout=async(plan:Plan)=>{
    const checkoutUid=user?.uid;
    setBusy(plan.id);
    setStatus({ kind: 'idle' });
    try {
      const order = await api<Order>('/v1/payments/order', { method: 'POST', body: JSON.stringify({ planId: plan.id }) }, await token());
      if(identity.current!==checkoutUid)return;
      if(order.provider==='CASHFREE'){
        remember({id:order.orderId,owner:plan.audience==='OWNER'});
        await loadCashfree();if(!window.Cashfree)throw new Error('Secure checkout is unavailable.');
        const redirectTarget=window.matchMedia('(min-width: 768px)').matches?'_self':'_modal';
        // Use Cashfree's full hosted checkout on laptops; let the provider render its QR flow.
        if(redirectTarget==='_self'){setBusy('');setStatus({kind:'pending',message:'Continue your payment on the secure checkout page.'});}
        const result=await window.Cashfree({mode:order.mode}).checkout({paymentSessionId:order.paymentSessionId,redirectTarget});
        if(redirectTarget==='_self'&&!result?.paymentDetails){
          if(result?.error)throw new Error(result.error.message||'Checkout could not open. Please try again.');
          return;
        }
        if(identity.current!==checkoutUid)return;
        setBusy('');
        if(result?.error||!result?.paymentDetails){setStatus({kind:'pending',message:'Checkout closed. If you paid, check your payment status.'});return;}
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
      if(identity.current!==checkoutUid)return;
      setBusy('');
      setStatus({ kind: 'error', message: errorMessage(err) });
    }
  };

  const customerPlans = (plans ?? []).filter((p) => p.audience === 'CUSTOMER');
  const ownerPlans = (plans ?? []).filter((p) => p.audience === 'OWNER');

  // Lowest price per property among paid credit packs (only highlighted when there is a real choice).
  const paidCredit = customerPlans.filter((p) => p.priceMinor > 0 && (p.creditLimit ?? 0) > 0);
  const perCredit = (p: Plan) => p.priceMinor / Math.max(1, p.creditLimit ?? 1);
  // The starter (lowest-priced) pack is never the "best value" pick.
  const starterId = paidCredit.length ? paidCredit.reduce((low, p) => (p.priceMinor < low.priceMinor ? p : low)).id : '';
  const valueCandidates = paidCredit.filter((p) => p.id !== starterId);
  const bestValueId = valueCandidates.length >= 2 ? valueCandidates.reduce((best, p) => (perCredit(p) < perCredit(best) ? p : best)).id : '';
  const validity = (days: number) => (days === 1 ? '24 hours' : `${days} days`);

  const planCard = (plan: Plan) => {
    const isFree = plan.priceMinor === 0;
    const isOwnerPlan = plan.audience === 'OWNER';
    const best = plan.id === bestValueId;
    const features = isFree
      ? [`FREE properties use no credits`, 'Save properties to your shortlist', 'List your own property free']
      : isOwnerPlan
        ? [`${plan.listingAllowance} more active listings`, 'Same review and publishing', `Valid for ${plan.durationDays} days, no auto-renew`]
        : [`Unlock ${plan.creditLimit} ${plan.creditLimit === 1 ? 'property' : 'properties'}`, 'Full details, all photos and owner contact', `Credits valid for ${validity(plan.durationDays)}`, 'Unlocked properties stay unlocked'];
    return (
      <section key={plan.id} id={`plan-${plan.id}`} className={`relative flex w-full scroll-mt-24 flex-col rounded-[22px] border bg-white p-6 sm:w-[calc(50%-10px)] lg:w-[calc(33.333%-14px)] xl:w-[calc(20%-16px)] ${plan.id === highlightPlan ? 'border-ink ring-4 ring-[#f5b301]/60' : best ? 'border-brand shadow-[var(--shadow-card)] ring-2 ring-brand/30' : 'border-line'}`}>
        {best && <span className="absolute -top-3 left-6 rounded-full bg-brand-strong px-3 py-1 text-xs font-bold uppercase tracking-wide text-white">Best value</span>}
        <h3 className="text-lg font-bold">{plan.name}</h3>
        <p className="mt-4 text-[2.2rem] font-extrabold leading-none tracking-tight">{isFree ? 'Free' : money(plan.priceMinor)}</p>
        <p className="mt-2 text-sm text-muted">{isFree ? 'Included with every account' : isOwnerPlan ? `Valid for ${plan.durationDays} days · taxes included` : `${plan.creditLimit} credits · taxes included`}</p>
        {!isFree && !isOwnerPlan && (plan.creditLimit ?? 0) > 0 && <p className="mt-3 inline-flex w-fit rounded-lg bg-brand-soft px-2.5 py-1 text-[13px] font-semibold text-brand-strong">{money(Math.round(perCredit(plan)))} per property</p>}
        {plan.description && isOwnerPlan && !isFree && <p className="mt-3 text-sm text-muted">{plan.description}</p>}
        <ul className="mt-6 flex-1 space-y-3 text-[15px]">
          {features.map((feature) => <li key={feature} className="flex gap-2.5"><Check className="mt-0.5 size-[18px] shrink-0 text-brand-strong" />{feature}</li>)}
        </ul>
        {isFree ? (
          user ? <Link to="/properties?free=true" className="btn btn-outline mt-7">See free properties</Link> : <Link to="/register" className="btn btn-outline mt-7">Create free account</Link>
        ) : (
          <button type="button" className="btn btn-primary mt-7 h-auto min-h-11 whitespace-normal text-center" disabled={Boolean(busy) || status.kind === 'waiting' || !paymentsEnabled} onClick={() => buy(plan)}>
            {busy === plan.id && <span className="spinner" />}{!paymentsEnabled ? 'Not available yet' : user ? `Get ${plan.name}` : 'Sign in to buy'}
          </button>
        )}
      </section>
    );
  };

  return (
    <div className="pb-20">
      {payChoice && <PayChoice plan={payChoice} email={profile?.email ?? user?.email} onClose={() => setPayChoice(null)} onCard={() => { const plan = payChoice; setPayChoice(null); void buy(plan, true); }} />}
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

        </div>
      </section>

      <div className="container-x mt-10">
        {status.kind === 'waiting' && <Notice tone="info" className="mb-6"><span className="flex items-center gap-2"><span className="spinner" />Checking your {status.plan} payment…</span></Notice>}
        {status.kind === 'active' && <Notice tone="success" className="mb-6">{status.owner ? 'Your extra listings are ready.' : `Your property credit pack is active${status.expiresAt ? ` until ${date(status.expiresAt)}` : ''}.`} <Link to={status.owner ? '/list-property' : '/properties'} className="link">{status.owner ? 'Add a listing' : 'Start browsing'}</Link></Notice>}
        {status.kind === 'pending' && <Notice tone="warning" className="mb-6">{status.message}</Notice>}
        {status.kind==='expired'&&<Notice tone="info" className="mb-6">This payment was confirmed. Its credit pack expired on {date(status.expiresAt)}. Properties you already unlocked remain available unless access was locked. <Link className="link" to="/dashboard?tab=plan">View your purchases</Link></Notice>}
        {pendingOrder&&<div className="mb-6 flex flex-wrap gap-3">
          <button type="button" className="btn btn-outline btn-sm" disabled={status.kind==='waiting'} onClick={()=>void confirm(pendingOrder.id,pendingOrder.owner)}>{status.kind==='waiting'?'Checking...':'Check payment status'}</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={status.kind==='waiting'} onClick={()=>{forget(pendingOrder.id);setStatus({kind:'idle'});if(returnOrder)navigate('/plans',{replace:true});}}>Dismiss</button>
        </div>}
        {returnOrder&&!user&&<Notice tone="info" className="mb-6">Sign in to the purchasing account to check this payment. <Link className="link" to="/login" state={{from:location.pathname+location.search}}>Sign in</Link></Notice>}
        {status.kind === 'error' && <Notice tone="error" className="mb-6" onDismiss={() => setStatus({ kind: 'idle' })}>{status.message}</Notice>}
        {!paymentsEnabled && plans && <Notice tone="info" className="mb-6">{paymentAvailability} You can browse plan prices and use the free features. No payment is being collected.</Notice>}

        {error ? <div className="rounded-3xl border border-line bg-white"><ErrorState message={error} onRetry={load} /></div> : !plans || waitingForAccess ? <CardSkeletonGrid count={3} /> : (
          <>
            <h2 className="sr-only">Plans for buyers and tenants</h2>
            <div className="flex flex-wrap justify-center gap-5 pt-3">{customerPlans.map(planCard)}</div>
            {ownerPlans.length > 0 && (
              <section className="mt-14">
                <p className="eyebrow"><Building2 />For property owners</p>
                <h2 className="mt-2 text-2xl font-extrabold">Need more listings?</h2>
                <p className="mt-1 text-muted">Owner plans add extra active listings on top of your free allowance.</p>
                <div className="mt-6 flex flex-wrap justify-center gap-5 pt-3">{ownerPlans.map(planCard)}</div>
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
        <p className="mt-8 text-center text-sm text-muted">Prices include applicable taxes. Each pack shows its credits and validity. Property prices, rent and deposits are not collected by Vilha. See our <Link to="/refund" className="link">refund policy</Link> and <Link to="/terms" className="link">terms</Link> and <Link to="/delivery" className="link">service delivery policy</Link>.</p>
      </div>
    </div>
  );
}

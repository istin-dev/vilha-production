import {useState} from 'react';
import {useAuth} from '../AuthContext';
import {api,errorMessage} from '../lib/api';

/** Diagnostics use the recorded order amount and the actual browser environment. */
export function PaymentMethodsCheck({orderId}:{orderId:string}){
  const {token}=useAuth();
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
  return <div className="mt-2 text-sm">
    <button type="button" className="link text-xs" disabled={busy} onClick={async()=>{
      setBusy(true);setMessage('');
      try{
        const result=await api<{device:string;methods:{method:string;eligible:boolean}[]}>(`/v1/payments/${encodeURIComponent(orderId)}/methods`,{signal:AbortSignal.timeout(12000)},await token());
        const methods=result.methods.filter(row=>row.eligible).map(row=>row.method);
        const upi=result.methods.some(row=>row.method==='upi'&&row.eligible);
        setMessage(`Cashfree currently lists ${methods.length?methods.join(', '):'no eligible methods'} for this amount on ${result.device}. ${result.device==='desktop'?(upi?'Desktop UPI uses a QR code. If it is missing in checkout, Vilha support needs Cashfree to check the desktop QR channel.':'UPI is not listed for this desktop request. Vilha support needs Cashfree to check desktop UPI/QR eligibility.'):'The payment methods offered in secure checkout are controlled by Cashfree.'}`);
      }catch(error){setMessage(errorMessage(error));}finally{setBusy(false);}
    }}>{busy?'Checking methods...':'Check available payment methods'}</button>
    {message&&<p role="status" className="mt-2 max-w-xl whitespace-normal text-xs text-muted">{message}</p>}
  </div>;
}

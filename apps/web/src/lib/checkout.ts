declare global {
  interface Window { Cashfree?: (options:{mode:'sandbox'|'production'})=>{checkout:(options:{paymentSessionId:string;redirectTarget:'_modal'|'_self'})=>Promise<{error?:{message?:string};paymentDetails?:unknown}|undefined>} }
}

let cashfreeLoader:Promise<void>|null=null;
export function loadCashfree(){
  if(window.Cashfree)return Promise.resolve();
  cashfreeLoader??=new Promise<void>((resolve,reject)=>{
    const script=document.createElement('script');script.src='https://sdk.cashfree.com/js/v3/cashfree.js';script.async=true;
    script.onload=()=>resolve();script.onerror=()=>{script.remove();cashfreeLoader=null;reject(new Error('Secure checkout could not load. Please try again.'));};document.head.appendChild(script);
  });return cashfreeLoader;
}

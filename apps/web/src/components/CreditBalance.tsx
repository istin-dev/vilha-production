import { useAuth } from '../AuthContext';
import { Link } from 'react-router-dom';
export function dateTime(value?:string|null){return value?new Date(value).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'})+' IST':'No expiry';}
export function CreditBalance(){
 const {user,access,accessLoading,refreshAccess}=useAuth();if(!user)return null;
 if(!access)return <section className="rounded-2xl border border-line bg-white p-5" aria-label="Property credit balance"><p>{accessLoading?'Loading your credits...':'Your balance could not be loaded.'}</p><button className="link mt-2" disabled={accessLoading} onClick={()=>void refreshAccess()}>Refresh credits</button></section>;
 return <section className="rounded-2xl border border-line bg-white p-5" aria-label="Property credit balance">
 <div className="flex items-center justify-between gap-3"><h2 className="font-bold">Your credits</h2><button type="button" className="link text-sm" disabled={accessLoading} onClick={()=>void refreshAccess()}>{accessLoading?'Updating...':'Refresh credits'}</button></div>
 <p className="mt-2 text-lg"><strong>{access.availableCredits}</strong> {access.availableCredits===1?'credit available':'credits available'}</p>
 <Link to="/plans" className="link mt-3 inline-block text-sm">Get more credits</Link>
 {access.packages?.map(p=><p key={p.id} className="mt-2 text-sm text-muted">{p.name}: {p.remaining} credits left. {p.expiresAt?`Valid until ${dateTime(p.expiresAt)}`:'No expiry'}.</p>)}
 </section>;
}

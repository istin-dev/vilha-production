import { useAuth } from '../AuthContext';
import { Link } from 'react-router-dom';
export function dateTime(value?:string|null){return value?new Date(value).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'})+' IST':'No expiry';}
export function CreditBalance(){
 const {access}=useAuth();if(!access)return null;
 return <section className="rounded-2xl border border-line bg-white p-5" aria-label="Property credit balance">
 <h2 className="font-bold">Your credits</h2>
 <p className="mt-2 text-lg"><strong>{access.availableCredits}</strong> {access.availableCredits===1?'credit available':'credits available'}</p>
 <p className="mt-2 text-sm text-muted">FREE properties cost no credits. Each paid property shows its cost. Unlocked properties use no more credits unless an administrator locks access again.</p>
 <Link to="/plans" className="link mt-3 inline-block text-sm">Get more credits</Link>
 {access.packages?.map(p=><p key={p.id} className="mt-2 text-sm text-muted">{p.name}: {p.remaining} credits left. Unused credits expire {dateTime(p.expiresAt)}.</p>)}
 </section>;
}

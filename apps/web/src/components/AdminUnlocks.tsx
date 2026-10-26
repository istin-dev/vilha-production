import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { api, errorMessage } from '../lib/api';
import { money } from '../lib/format';
import { useDebounced } from '../lib/hooks';
import { ConfirmDialog, Notice, Pagination } from './ui';

type Unlock = { user_uid:string; property_id:string; user_name:string; user_email:string; user_role:string; owner_uid:string; title:string; slug:string; locality:string; price_minor:number; unlocked_at:string; locked_at:string|null; credits_spent:number; unlock_version:number };
type Result = { items:Unlock[]; total:number; page:number; limit:number };
export function AdminUnlocks({ onChanged }: { onChanged:()=>unknown }) {
  const { token } = useAuth();
  const [query,setQuery]=useState(''), [status,setStatus]=useState(''), [page,setPage]=useState(1);
  const search=useDebounced(query,250), request=useRef(0);
  const [data,setData]=useState<Result|null>(null), [loading,setLoading]=useState(false), [error,setError]=useState(''), [message,setMessage]=useState('');
  const [selected,setSelected]=useState<Unlock|null>(null);
  const load=useCallback(async()=>{
    const id=++request.current; setLoading(true);setError('');
    try { const t=await token(); const result=await api<Result>(`/v1/manage/unlocks?${new URLSearchParams({search,status,page:String(page),limit:'25'})}`,{},t); if(id===request.current)setData(result); }
    catch(e){if(id===request.current)setError(errorMessage(e));}
    finally{if(id===request.current)setLoading(false);}
  },[token,search,status,page]);
  useEffect(()=>{void load();return()=>{request.current++;};},[load]);
  const restoring=Boolean(selected?.locked_at);
  const changeAccess=async()=>{
    if(!selected)return;
    try { await api(`/v1/manage/users/${encodeURIComponent(selected.user_uid)}/unlocks/${encodeURIComponent(selected.property_id)}/${restoring?'restore':'lock'}`,{method:'POST',body:JSON.stringify({version:selected.unlock_version})},await token());setMessage(restoring?'Property access restored for this user. No credits were charged or refunded.':'Property locked for this user. The cover remains visible. Previously spent credits were not refunded.');await load();onChanged(); }
    catch(e){setError(errorMessage(e));await load();setError(errorMessage(e));}
  };
  return <section className="space-y-5">
    <div><h2 className="text-xl font-bold">Property unlocks</h2><p className="mt-2 text-sm text-muted">Review user access and lock individual properties. Locking does not refund credits. The cover photo stays visible. Other photos and contact details require an unlock, or you can restore access without charging credits.</p></div>
    {error&&<Notice tone="error">{error}</Notice>}{message&&<Notice tone="success" onDismiss={()=>setMessage('')}>{message}</Notice>}
    <div className="flex flex-wrap gap-3"><input className="field min-w-0 flex-1" aria-label="Search property unlocks" placeholder="Search by user, email or property" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}}/><select className="field w-auto" aria-label="Unlock status" value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">All access</option><option value="UNLOCKED">Unlocked</option><option value="LOCKED">Locked</option></select><button className="btn btn-outline" disabled={loading} onClick={()=>void load()}>Refresh unlocks</button></div>
    <div className="table-scroll" aria-busy={loading}><table className="data-table"><thead><tr><th>User</th><th>Property</th><th>Last unlocked</th><th>Credits spent</th><th>Access</th><th>Action</th></tr></thead><tbody>{data?.items.map(row=><tr key={`${row.user_uid}:${row.property_id}`}><td><div className="font-semibold">{row.user_name||row.user_email}</div><div className="text-sm text-muted">{row.user_email}</div></td><td><Link className="font-semibold text-sky" to={`/properties/${row.slug}`}>{row.title}</Link><div className="text-sm text-muted">{row.locality} · {money(row.price_minor)}</div></td><td>{new Date(row.unlocked_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</td><td>{row.credits_spent}</td><td>{row.locked_at?'Locked':'Unlocked'}</td><td><button className="btn btn-outline btn-sm" disabled={row.user_role==='ADMIN'||row.user_uid===row.owner_uid} onClick={()=>setSelected(row)}>{row.locked_at?'Restore access':'Lock property'}</button></td></tr>)}</tbody></table>{!loading&&data?.total===0&&<p className="p-6 text-muted">No property unlocks match your search.</p>}</div>
    {data&&<Pagination page={page} total={data.total} pageSize={25} onPage={setPage}/>}
    {selected&&<ConfirmDialog title={restoring?'Restore property access?':'Lock this property for this user?'} description={restoring?`Restore photos, phone and WhatsApp for ${selected.user_name||selected.user_email} on ${selected.title}. No credits will be charged or refunded.`:`${selected.user_name||selected.user_email} will lose access to additional photos, phone and WhatsApp for ${selected.title}. The cover photo stays visible. They must unlock it again at its current credit cost unless you restore access. Previously spent credits will not be refunded.`} confirmLabel={restoring?'Restore access':'Lock property'} tone={restoring?'primary':'danger'} onConfirm={changeAccess} onClose={()=>setSelected(null)}/>}
  </section>;
}

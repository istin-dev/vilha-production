import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { api, errorMessage } from '../lib/api';
import { dateTime, money } from '../lib/format';
import { useDebounced } from '../lib/hooks';
import { ConfirmDialog, Notice, Pagination } from './ui';

type Unlock = { user_uid:string; property_id:string; user_name:string; user_email:string; user_role:string; owner_uid:string; title:string; slug:string; locality:string; price_minor:number; property_state:string; unlocked_at:string; locked_at:string|null; credits_spent:number; unlock_version:number };
type Result = { items:Unlock[]; total:number; page:number; limit:number };

/** Unlocks on listings that are no longer public need no action: customers cannot open them any more. */
const listingNote = (state:string) => state === 'ARCHIVED'
  ? { badge: 'Listing removed', note: 'Removed by the owner. Customers no longer see it, so no action is needed.' }
  : { badge: 'Not live', note: 'Not visible to customers right now (in review, returned or a draft).' };

export function AdminUnlocks({ onChanged, refreshKey }: { onChanged:()=>unknown; refreshKey:number }) {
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
  useEffect(()=>{void load();return()=>{request.current++;};},[load,refreshKey]);
  const restoring=Boolean(selected?.locked_at);
  const changeAccess=async()=>{
    if(!selected)return;
    try { await api(`/v1/manage/users/${encodeURIComponent(selected.user_uid)}/unlocks/${encodeURIComponent(selected.property_id)}/${restoring?'restore':'lock'}`,{method:'POST',body:JSON.stringify({version:selected.unlock_version})},await token());setMessage(restoring?'Property access restored for this user. No credits were charged or refunded.':'Property locked for this user. The cover remains visible. Previously spent credits were not refunded.');await load();onChanged(); }
    catch(e){setError(errorMessage(e));await load();setError(errorMessage(e));}
  };

  const live=(row:Unlock)=>row.property_state==='APPROVED';
  const property=(row:Unlock)=>live(row)
    ? <><Link className="font-semibold text-sky" to={`/properties/${row.slug}`}>{row.title}</Link><div className="text-sm text-muted">{row.locality} · {money(row.price_minor)}</div></>
    : <><span className="font-semibold text-muted line-through decoration-1">{row.title}</span> <span className="badge badge-warning">{listingNote(row.property_state).badge}</span><div className="text-sm text-muted">{row.locality} · {money(row.price_minor)}</div><div className="mt-1 text-xs text-subtle">{listingNote(row.property_state).note}</div></>;
  const access=(row:Unlock)=>!live(row)?<span className="text-muted">—</span>:row.locked_at?<span className="badge badge-warning">Locked</span>:<span className="badge badge-success">Unlocked</span>;
  const action=(row:Unlock)=>!live(row)?<span className="text-sm text-muted">No action needed</span>
    :<button className="btn btn-outline btn-sm" disabled={row.user_role==='ADMIN'||row.user_uid===row.owner_uid} onClick={()=>setSelected(row)}>{row.locked_at?'Restore access':'Lock property'}</button>;

  return <section className="space-y-5">
    <p className="text-sm text-muted">Review user access and lock individual properties. Locking does not refund credits. The cover photo stays visible. Other photos and contact details require an unlock, or you can restore access without charging credits.</p>
    {error&&<Notice tone="error">{error}</Notice>}{message&&<Notice tone="success" onDismiss={()=>setMessage('')}>{message}</Notice>}
    <div className="flex flex-col gap-3 sm:flex-row">
      <input className="field min-w-0 sm:flex-1" aria-label="Search property unlocks" placeholder="Search by user, email or property" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}}/>
      <select className="field sm:w-60" aria-label="Unlock status" value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}>
        <option value="">All unlocks</option><option value="UNLOCKED">Unlocked</option><option value="LOCKED">Locked by admin</option><option value="REMOVED">Listing removed or not live</option>
      </select>
    </div>
    <div aria-busy={loading}>
      <ul className="space-y-3 md:hidden">{data?.items.map(row=><li key={`${row.user_uid}:${row.property_id}`} className={`rounded-2xl border border-line p-4 ${live(row)?'bg-white':'bg-canvas'}`}>
        <div>{property(row)}</div>
        <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 border-t border-line pt-3 text-sm">
          <dt className="font-semibold text-muted">User</dt><dd className="min-w-0 break-words">{row.user_name||row.user_email}<div className="text-muted">{row.user_email}</div></dd>
          <dt className="font-semibold text-muted">Unlocked</dt><dd>{dateTime(row.unlocked_at)} · {row.credits_spent} credit{row.credits_spent===1?'':'s'}</dd>
          <dt className="font-semibold text-muted">Access</dt><dd>{access(row)}</dd>
        </dl>
        <div className="mt-3">{action(row)}</div>
      </li>)}</ul>
      <div className="table-scroll hidden md:block"><table className="data-table"><thead><tr><th>User</th><th>Property</th><th>Last unlocked</th><th>Credits</th><th>Access</th><th>Action</th></tr></thead><tbody>{data?.items.map(row=><tr key={`${row.user_uid}:${row.property_id}`} className={live(row)?'':'bg-canvas'}><td><div className="font-semibold">{row.user_name||row.user_email}</div><div className="text-sm text-muted">{row.user_email}</div></td><td>{property(row)}</td><td className="whitespace-nowrap">{dateTime(row.unlocked_at)}</td><td>{row.credits_spent}</td><td>{access(row)}</td><td>{action(row)}</td></tr>)}</tbody></table></div>
      {!loading&&data?.total===0&&<p className="rounded-2xl border border-line bg-white p-6 text-muted">No property unlocks match your search.</p>}
    </div>
    {data&&<Pagination page={page} total={data.total} pageSize={25} onPage={setPage}/>}
    {selected&&<ConfirmDialog title={restoring?'Restore property access?':'Lock this property for this user?'} description={restoring?`Restore photos, phone and WhatsApp for ${selected.user_name||selected.user_email} on ${selected.title}. No credits will be charged or refunded.`:`${selected.user_name||selected.user_email} will lose access to additional photos, phone and WhatsApp for ${selected.title}. The cover photo stays visible. They must unlock it again at its current credit cost unless you restore access. Previously spent credits will not be refunded.`} confirmLabel={restoring?'Restore access':'Lock property'} tone={restoring?'primary':'danger'} onConfirm={changeAccess} onClose={()=>setSelected(null)}/>}
  </section>;
}

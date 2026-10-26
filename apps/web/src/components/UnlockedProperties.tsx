import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye } from 'lucide-react';
import { useAuth } from '../AuthContext';
import { api, errorMessage } from '../lib/api';
import type { Property } from '../types';
import { PropertyCard } from './PropertyCard';
import { dateTime } from './CreditBalance';
import { EmptyState, ErrorState, PageLoader, Pagination } from './ui';

type Result={items:(Property&{unlockedAt:string})[];total:number;page:number;limit:number};
export function UnlockedProperties(){
 const {token,refreshAccess}=useAuth();
 const [page,setPage]=useState(1),[data,setData]=useState<Result|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false);
 const sequence=useRef(0);
 const load=useCallback(async()=>{
  const id=++sequence.current;setLoading(true);setError('');
  try{const result=await api<Result>(`/v1/me/unlocked-properties?page=${page}`,{},await token());if(id===sequence.current){setData(result);if(result.total>0&&page>Math.ceil(result.total/result.limit))setPage(Math.ceil(result.total/result.limit));}}
  catch(e){if(id===sequence.current)setError(errorMessage(e));}
  finally{if(id===sequence.current)setLoading(false);}
 },[token,page]);
 useEffect(()=>{void load();const focus=()=>{void load();void refreshAccess();};window.addEventListener('focus',focus);return()=>{sequence.current++;window.removeEventListener('focus',focus);};},[load,refreshAccess]);
 if(error)return <ErrorState title="Unlocked properties could not load" message={error} onRetry={()=>void load()}/>;
 if(!data)return <PageLoader label="Loading unlocked properties…"/>;
 return <section aria-label="Your unlocked properties"><div className="mb-5 flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted">{data.total} {data.total===1?'property':'properties'} unlocked · No credits needed to revisit.</p><button className="btn btn-outline btn-sm" disabled={loading} onClick={()=>void load()}>Refresh properties</button></div>
 {data.items.length?<div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{data.items.map(property=><div key={property.id}><PropertyCard property={property}/><p className="mt-2 text-xs text-muted">Unlocked {dateTime(property.unlockedAt)}</p></div>)}</div>:<div className="rounded-2xl border border-line bg-white"><EmptyState icon={Eye} title="No unlocked properties yet" action={<Link className="btn btn-primary" to="/properties">Browse properties</Link>}>Properties you unlock will appear here. If access is locked later, unlock the property again or contact support.</EmptyState></div>}
 <Pagination page={page} total={data.total} pageSize={data.limit} onPage={setPage}/></section>;
}

import {useCallback,useEffect,useRef,useState} from 'react';
import {useAuth} from '../AuthContext';
import {api,errorMessage} from '../lib/api';
import {dateTime} from './CreditBalance';
import {ConfirmDialog,Modal,Notice} from './ui';

export type EnquiryThread={id:string;title:string;message:string;customer_name:string;owner_name:string;customer_uid:string;owner_uid:string;created_at:string};
type Reply={id:string;sender_uid:string;sender_name:string;message:string;created_at:string};
type Messages={messages:Reply[];hasMore:boolean};

export function EnquiryConversation({enquiry,onClose,onChanged}:{enquiry:EnquiryThread;onClose:()=>void;onChanged:()=>Promise<void>}){
  const {user,token}=useAuth();
  const [messages,setMessages]=useState<Reply[]>([]),[hasMore,setHasMore]=useState(false);
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [reply,setReply]=useState(''),[deleting,setDeleting]=useState(false);
  const operation=useRef<{id:string;message:string}|null>(null);
  const tokenRef=useRef(token);tokenRef.current=token;
  const load=useCallback(async(before?:string)=>{
    setLoading(true);setError('');
    try{
      const result=await api<Messages>(`/v1/workspace/enquiries/${encodeURIComponent(enquiry.id)}/messages${before?`?before=${encodeURIComponent(before)}`:''}`,{signal:AbortSignal.timeout(10000)},await tokenRef.current());
      setMessages(rows=>before?[...result.messages,...rows]:result.messages);setHasMore(result.hasMore);
    }catch(e){setError(errorMessage(e));}finally{setLoading(false);}
  },[enquiry.id]);
  useEffect(()=>{void load();},[load]);
  const send=async()=>{
    if(busy||!reply.trim())return;
    setBusy(true);setError('');
    if(operation.current?.message!==reply.trim())operation.current={id:crypto.randomUUID(),message:reply.trim()};
    try{
      await api(`/v1/workspace/enquiries/${encodeURIComponent(enquiry.id)}/messages`,{method:'POST',body:JSON.stringify(operation.current),signal:AbortSignal.timeout(12000)},await token());
      setReply('');operation.current=null;await load();await onChanged();
    }catch(e){setError(errorMessage(e));}finally{setBusy(false);}
  };
  // Closing this dialog discards only the unsent draft. Deletion is separately confirmed.
  if(deleting)return <ConfirmDialog title="Delete this conversation for you?" description="It will be removed from your Enquiries. The other person keeps their copy. If they send a new reply, the conversation will come back." confirmLabel="Delete for me" onClose={()=>setDeleting(false)} onConfirm={async()=>{
    await api(`/v1/workspace/enquiries/${encodeURIComponent(enquiry.id)}`,{method:'DELETE'},await token());
    await onChanged();onClose();
  }}/>;
  return <Modal title={enquiry.title} description="Enquiry conversation" onClose={onClose}>
    <div className="max-h-[45vh] space-y-3 overflow-y-auto" aria-label="Conversation messages">
      <article className="rounded-xl bg-canvas p-4"><p className="text-xs text-muted">{enquiry.customer_name} · {dateTime(enquiry.created_at)}</p><p className="mt-2 whitespace-pre-wrap break-words">{enquiry.message}</p></article>
      {hasMore&&<button className="link text-sm" disabled={loading} onClick={()=>void load(messages[0]?.id)}>Load earlier replies</button>}
      {messages.map(message=><article key={message.id} className={`rounded-xl p-4 ${message.sender_uid===user?.uid?'bg-brand-soft':'bg-canvas'}`}><p className="text-xs text-muted">{message.sender_uid===user?.uid?'You':message.sender_name} · {dateTime(message.created_at)}</p><p className="mt-2 whitespace-pre-wrap break-words">{message.message}</p></article>)}
    </div>
    {error&&<Notice tone="error" className="mt-3">{error}</Notice>}
    <button type="button" className="link mt-3 text-sm" disabled={loading||busy} onClick={()=>void load()}>{loading?'Loading replies...':'Refresh replies'}</button>
    <form className="mt-4" onSubmit={event=>{event.preventDefault();void send();}}>
      <label><span className="label">Your reply</span><textarea className="field min-h-24" maxLength={2000} value={reply} onChange={event=>setReply(event.target.value)} placeholder="Write your reply..." required disabled={busy}/></label>
      <div className="mt-3 flex flex-wrap justify-between gap-3"><button type="submit" className="btn btn-primary btn-sm" disabled={busy||loading||!reply.trim()}>{busy?'Sending...':'Send reply'}</button><button type="button" className="btn btn-danger-outline btn-sm" disabled={busy} onClick={()=>setDeleting(true)}>Delete for me</button></div>
    </form>
  </Modal>;
}

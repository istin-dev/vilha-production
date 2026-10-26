import { useEffect, useState, type ImgHTMLAttributes } from 'react';
import { useAuth } from '../AuthContext';
import { API_URL } from '../lib/api';

/** Unlocked property photos are fetched with the member token, never a token in the URL. */
export function AccessImage({ src = '', ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  const { token, user, access } = useAuth();
  const [blob, setBlob] = useState('');
  const protectedPhoto=src.startsWith(`${API_URL}/v1/images/`) && src.includes('protected=1');
  useEffect(() => {
    if (!protectedPhoto) return;
    let alive=true, objectUrl='';
    setBlob('');
    void (async()=>{
      try {
        const t=await token();
        const response=await fetch(src,{headers:t?{authorization:`Bearer ${t}`}:{},cache:'no-store'});
        if(!response.ok)return;
        objectUrl=URL.createObjectURL(await response.blob());
        if(alive)setBlob(objectUrl);else URL.revokeObjectURL(objectUrl);
      } catch { /* Use a neutral placeholder if access expires. */ }
    })();
    return ()=>{alive=false;if(objectUrl)URL.revokeObjectURL(objectUrl)};
  },[src,protectedPhoto,token,user?.uid,access?.unlockedProperties]);
  if(protectedPhoto&&!blob)return <div className={`bg-gradient-to-br from-slate-200 to-teal-100 ${props.className??''}`} role="img" aria-label="Property photo unavailable" />;
  return <img {...props} src={protectedPhoto?blob:src} />;
}

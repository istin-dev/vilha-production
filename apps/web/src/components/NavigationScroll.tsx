import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

// Save per history entry, so returning after login never reuses an old URL's position.
const positions = new Map<string, number>();
try { for (const [key,value] of JSON.parse(sessionStorage.getItem('vilha-scroll-entries')||'[]')) if(typeof key==='string'&&typeof value==='number')positions.set(key,value); } catch { /* Storage may be unavailable. */ }
export function NavigationScroll() {
  const location=useLocation(), navigation=useNavigationType();
  const key=useRef(location.key), restoring=useRef(false);
  useEffect(()=>{
    const previous=history.scrollRestoration;history.scrollRestoration='manual';
    const save=()=>{if(!restoring.current)positions.set(key.current,window.scrollY);};
    const persist=()=>{save();try{sessionStorage.setItem('vilha-scroll-entries',JSON.stringify([...positions].slice(-100)));}catch{/* Optional storage. */}};
    window.addEventListener('scroll',save,{passive:true});window.addEventListener('pagehide',persist);
    return()=>{window.removeEventListener('scroll',save);window.removeEventListener('pagehide',persist);history.scrollRestoration=previous;};
  },[]);
  useLayoutEffect(()=>{
    key.current=location.key;restoring.current=true;
    const target=navigation==='POP'?(positions.get(location.key)??0):0;
    let stopped=false,observer:ResizeObserver|undefined;
    const stop=()=>{stopped=true;restoring.current=false;observer?.disconnect();};
    const restore=()=>{
      if(stopped)return;
      if(location.hash){
        let id=location.hash.slice(1);try{id=decodeURIComponent(id);}catch{/* Use the literal hash. */}
        const element=document.getElementById(id);if(element){element.scrollIntoView({behavior:'instant'});stop();}
      } else {
        window.scrollTo({top:target,left:0,behavior:'instant'});
        if(Math.abs(window.scrollY-target)<2)stop();
      }
    };
    // Client-loaded pages can be shorter than the saved position on their first paint.
    observer=new ResizeObserver(restore);observer.observe(document.getElementById('main')||document.body);restore();
    const timer=window.setTimeout(stop,5000);
    window.addEventListener('wheel',stop,{passive:true});window.addEventListener('touchstart',stop,{passive:true});window.addEventListener('keydown',stop);
    return()=>{stop();clearTimeout(timer);window.removeEventListener('wheel',stop);window.removeEventListener('touchstart',stop);window.removeEventListener('keydown',stop);};
  },[location.key,location.hash,navigation]);
  return null;
}

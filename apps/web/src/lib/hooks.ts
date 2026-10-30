import { useEffect, useState, type RefObject } from 'react';
import { api } from './api';
import type { SiteConfig } from '../types';

const SITE = 'Vilha';
const DEFAULT_DESCRIPTION = 'Find houses for sale or rent and land for sale, listed directly by owners. Browse, shortlist and contact owners without brokers.';

function setMeta(selector: string, attribute: 'name' | 'property', key: string, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(selector);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.content = content;
}

/** Sets the document title and description/social metadata for client-rendered pages. */
export function usePageMeta(title: string, description = DEFAULT_DESCRIPTION, options: { noindex?: boolean } = {}) {
  const { noindex = false } = options;
  useEffect(() => {
    const full = title ? `${title} | ${SITE}` : `${SITE} | Homes, rentals and land direct from owners`;
    document.title = full;
    setMeta('meta[name="description"]', 'name', 'description', description);
    setMeta('meta[property="og:title"]', 'property', 'og:title', full);
    setMeta('meta[property="og:description"]', 'property', 'og:description', description);
    setMeta('meta[property="og:url"]', 'property', 'og:url', window.location.href);
    setMeta('meta[name="robots"]', 'name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow');
  }, [title, description, noindex]);
}

let configPromise: Promise<SiteConfig> | null = null;
let configFetchedAt=0;
const fallbackConfig: SiteConfig = {
  district: 'Villupuram', freeProperties: 5, ownerListingLimitEnabled: false, ownerFreeQuota: 5, maxPropertyImages: 10, maxUploadBytes: 1_400_000,
  publicCoverPhoto: true, turnstileRequired: false, paymentsEnabled: false,
};

/** Public marketplace configuration (district, limits). Refreshed while visible and when returning to the page. */
export function useConfig() {
  const [config, setConfig] = useState<SiteConfig>(fallbackConfig);
  useEffect(() => {
    let alive = true;
    const update=()=>{
      if(document.visibilityState==='hidden')return;
      if(!configPromise||Date.now()-configFetchedAt>15000){
        configFetchedAt=Date.now();
        configPromise=api<SiteConfig>('/v1/config',{cache:'no-store',signal:AbortSignal.timeout(10000)}).catch(()=>{configPromise=null;return fallbackConfig;});
      }
      void configPromise.then(value=>{if(alive)setConfig({...value,district:value.district==='CLIENT_DISTRICT'?fallbackConfig.district:value.district});});
    };
    update();
    const timer=window.setInterval(update,30000);
    window.addEventListener('focus',update);
    document.addEventListener('visibilitychange',update);
    return()=>{alive=false;clearInterval(timer);window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',update);};
  }, []);
  return config;
}

export function useDebounced<T>(value: T, delay = 350) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/**
 * Keeps a sticky side panel inside the visible screen so it scrolls on its own. Its height is
 * the space left below it (smaller while the page title is still on screen). Scrolling over it
 * only stays inside the panel when it really has more content than fits; otherwise the page
 * scrolls as usual.
 */
export function useStickyScrollPanel(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    let frame = 0;
    const fit = () => {
      frame = 0;
      if (!panel.offsetParent) return; // hidden on small screens
      const stickyTop = parseFloat(getComputedStyle(panel).top) || 0;
      // Once the panel sticks (or is pushed up at the end of the list), use its sticky position.
      const top = Math.max(panel.getBoundingClientRect().top, stickyTop);
      panel.style.maxHeight = `${Math.max(240, Math.floor(window.innerHeight - top - 20))}px`;
      panel.style.overscrollBehavior = panel.scrollHeight > panel.clientHeight + 1 ? 'contain' : 'auto';
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(fit); };
    fit();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    // The filters change height when switching between rent, sale and land.
    const observer = new ResizeObserver(schedule);
    for (const child of Array.from(panel.children)) observer.observe(child);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      observer.disconnect();
    };
  }, [ref]);
}

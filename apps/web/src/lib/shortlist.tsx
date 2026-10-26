import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from '../AuthContext';
import { api } from './api';

/** Most properties shown side by side; more than four does not fit on a phone. */
export const COMPARE_LIMIT = 4;
const COMPARE_KEY = 'vilha-compare';

export type CompareItem = { id: string; title: string };

type Shortlist = {
  /** Ids of the signed-in user's saved properties. */
  saved: ReadonlySet<string>;
  /** Saves or unsaves a property. Returns false when the user must sign in first. */
  toggleSaved: (id: string, save?: boolean) => Promise<boolean>;
  compare: CompareItem[];
  inCompare: (id: string) => boolean;
  /** Adds or removes a property. Returns false when the compare list is already full. */
  toggleCompare: (item: CompareItem) => boolean;
  removeCompare: (id: string) => void;
  clearCompare: () => void;
  /** Short message shown near the compare bar, e.g. when the list is full. */
  notice: string;
  notify: (text: string) => void;
};

const ShortlistContext = createContext<Shortlist | null>(null);

function readCompare(): CompareItem[] {
  try {
    const value = JSON.parse(localStorage.getItem(COMPARE_KEY) || '[]');
    return Array.isArray(value) ? value.filter((v) => typeof v?.id === 'string' && typeof v?.title === 'string').slice(0, COMPARE_LIMIT) : [];
  } catch {
    return [];
  }
}

export function ShortlistProvider({ children }: { children: ReactNode }) {
  const { user, token } = useAuth();
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set());
  const [compare, setCompare] = useState<CompareItem[]>(readCompare);
  const [notice, setNotice] = useState('');
  const notify = useCallback((text: string) => setNotice(text), []);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Load the saved list once per signed-in user; clear it on sign-out.
  useEffect(() => {
    if (!user) { setSaved(new Set()); return; }
    let alive = true;
    void (async () => {
      try {
        const list = await api<{ id: string }[]>('/v1/favourites', {}, await token());
        if (alive) setSaved(new Set(list.map((p) => p.id)));
      } catch { /* the hearts simply start empty */ }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  const toggleSaved = useCallback(async (id: string, save?: boolean) => {
    if (!user) return false;
    const next = save ?? !saved.has(id);
    const apply = (on: boolean) => setSaved((current) => {
      const copy = new Set(current);
      if (on) copy.add(id); else copy.delete(id);
      return copy;
    });
    apply(next); // update the heart straight away
    try {
      await api(`/v1/favourites/${id}`, { method: next ? 'POST' : 'DELETE' }, await token());
    } catch (error) {
      apply(!next);
      throw error;
    }
    return true;
  }, [user, saved, token]);

  // Keep the compare list in this browser and in step across open tabs.
  useEffect(() => {
    try { localStorage.setItem(COMPARE_KEY, JSON.stringify(compare)); } catch { /* storage unavailable */ }
  }, [compare]);
  useEffect(() => {
    const sync = (event: StorageEvent) => { if (event.key === COMPARE_KEY) setCompare(readCompare()); };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  const toggleCompare = useCallback((item: CompareItem) => {
    if (compare.some((c) => c.id === item.id)) {
      setCompare(compare.filter((c) => c.id !== item.id));
      return true;
    }
    if (compare.length >= COMPARE_LIMIT) return false;
    setCompare([...compare, { id: item.id, title: item.title }]);
    return true;
  }, [compare]);

  const value = useMemo<Shortlist>(() => ({
    saved,
    toggleSaved,
    compare,
    inCompare: (id) => compare.some((c) => c.id === id),
    toggleCompare,
    removeCompare: (id) => setCompare((current) => current.filter((c) => c.id !== id)),
    clearCompare: () => setCompare([]),
    notice,
    notify,
  }), [saved, toggleSaved, compare, toggleCompare, notice, notify]);

  return <ShortlistContext.Provider value={value}>{children}</ShortlistContext.Provider>;
}

export function useShortlist() {
  const value = useContext(ShortlistContext);
  if (!value) throw new Error('useShortlist must be used inside ShortlistProvider');
  return value;
}

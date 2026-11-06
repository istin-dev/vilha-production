import { useEffect, useRef, useState } from 'react';
import { api, errorMessage } from './api';

export type Paged<T> = { items: T[]; total: number; page: number; limit: number; counts?: Record<string, number>; statuses?: string[] };

/**
 * Loads one page of an admin list from the server (search, filters and page number are sent as query
 * parameters). Reloads when any parameter or `reloadKey` changes; stale responses are ignored.
 */
export function usePaged<T>(path: string, params: Record<string, string | number>, token: () => Promise<string | null | undefined>, reloadKey = 0, enabled = true) {
  const [data, setData] = useState<Paged<T> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(0);
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined).map(([k, v]) => [k, String(v)])).toString();
  useEffect(() => {
    if (!enabled) return;
    const id = ++request.current;
    setLoading(true);
    setError('');
    void (async () => {
      try {
        const result = await api<Paged<T>>(`${path}?${query}`, {}, (await token()) ?? undefined);
        if (id === request.current) setData(result);
      } catch (e) {
        if (id === request.current) setError(errorMessage(e));
      } finally {
        if (id === request.current) setLoading(false);
      }
    })();
  }, [path, query, token, reloadKey, enabled]);
  return { data, loading, error };
}

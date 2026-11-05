import { CheckCircle2, HardDrive } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../AuthContext';
import { api, errorMessage } from '../lib/api';
import { Notice } from './ui';

type Status = { r2Connected: boolean; d1Photos: number; d1Bytes: number; r2Photos: number; r2Bytes: number; breakdown?: { live: number; notPublished: number; archived: number } };
const mb = (bytes: number) => `${(bytes / 1_048_576).toFixed(1)} MB`;

/** Admin → Settings: where property photos are stored, and moving old database photos to R2. */
export function AdminStorage() {
  const { token } = useAuth();
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const [running, setRunning] = useState(false);
  const stop = useRef(false);

  const load = useCallback(async () => {
    try { setStatus(await api<Status>('/v1/manage/storage', {}, await token())); } catch (e) { setError(errorMessage(e)); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  const cleanup = async () => {
    setRunning(true); setError('');
    try {
      const result = await api<{ checked: number; removed: number }>('/v1/manage/storage/cleanup', { method: 'POST', body: '{}' }, await token());
      setProgress(result.removed ? `Removed ${result.removed} unused file${result.removed === 1 ? '' : 's'} from R2 (checked ${result.checked}).` : `No unused files found (checked ${result.checked}).`);
    } catch (e) { setError(errorMessage(e)); }
    finally { setRunning(false); await load(); }
  };

  // Moves photos in small batches until none are left (or the admin stops it).
  const moveAll = async () => {
    setRunning(true); setError(''); stop.current = false;
    let moved = 0, failed = 0;
    try {
      for (let round = 0; round < 400 && !stop.current; round++) {
        const result = await api<{ moved: number; failed: number; remaining: number }>('/v1/manage/storage/migrate-photos', { method: 'POST', body: JSON.stringify({ limit: 10 }) }, await token());
        moved += result.moved; failed += result.failed;
        setProgress(`Moved ${moved} photo${moved === 1 ? '' : 's'}${failed ? `, ${failed} could not be moved` : ''}. ${result.remaining} left.`);
        if (!result.remaining || (!result.moved && result.failed)) break;
      }
    } catch (e) { setError(errorMessage(e)); }
    finally { setRunning(false); await load(); }
  };

  return (
    <section className="rounded-[22px] border border-line bg-white p-6" aria-labelledby="photo-storage">
      <h2 id="photo-storage" className="flex items-center gap-2 text-lg font-bold"><HardDrive className="size-5 text-brand-strong" aria-hidden="true" />Photo storage</h2>
      {error && <Notice tone="error" className="mt-3">{error}</Notice>}
      {!status ? <p className="mt-3 text-sm text-muted">Loading…</p> : (
        <>
          <p className="mt-2 text-sm text-muted">{status.r2Connected ? 'New photos are saved in Cloudflare R2. Photos uploaded earlier may still be in the database.' : 'R2 is not connected. Photos are saved in the database.'}</p>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl bg-canvas p-4"><dt className="text-muted">In R2</dt><dd className="mt-1 text-xl font-extrabold text-ink">{status.r2Photos}<span className="ml-1 text-sm font-semibold text-muted">· {mb(status.r2Bytes)}</span></dd></div>
            <div className="rounded-xl bg-canvas p-4"><dt className="text-muted">Still in database</dt><dd className="mt-1 text-xl font-extrabold text-ink">{status.d1Photos}<span className="ml-1 text-sm font-semibold text-muted">· {mb(status.d1Bytes)}</span></dd></div>
          </dl>
          {status.breakdown && <p className="mt-3 text-sm text-muted">Photos by listing: <b className="text-ink">{status.breakdown.live}</b> on live listings · <b className="text-ink">{status.breakdown.notPublished}</b> on drafts or listings in review · <b className="text-ink">{status.breakdown.archived}</b> on hidden (archived) listings. Archived photos are kept so a listing can be restored; deleting the listing in Admin → Listings removes them.</p>}
          {progress && <p className="mt-3 text-sm font-semibold text-ink" role="status">{progress}</p>}
          {status.r2Connected && (status.d1Photos > 0 ? (
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary btn-sm" disabled={running} onClick={moveAll}>{running && <span className="spinner" />}{running ? 'Moving photos…' : `Move ${status.d1Photos} photo${status.d1Photos === 1 ? '' : 's'} to R2`}</button>
              {running && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { stop.current = true; }}>Stop</button>}
            </div>
          ) : <p className="mt-4 flex items-center gap-2 text-sm font-semibold text-success"><CheckCircle2 className="size-4" aria-hidden="true" />All photos are in R2.</p>)}
          {status.r2Connected && <div className="mt-4 border-t border-line pt-4"><button type="button" className="btn btn-outline btn-sm" disabled={running} onClick={cleanup}>Remove unused files from R2</button><p className="mt-2 text-xs text-muted">Deletes R2 files that no listing uses any more (deleted photos, removed listings, interrupted uploads). Files from the last hour are kept.</p></div>}
          {status.r2Connected && status.d1Photos > 0 && <p className="mt-3 text-xs text-muted">Each photo is copied to R2 and checked before its database copy is removed. Photos stay visible throughout. Hidden camera details are removed during the move.</p>}
        </>
      )}
    </section>
  );
}

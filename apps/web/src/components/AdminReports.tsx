import { Flag, Phone } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../AuthContext';
import { api, errorMessage } from '../lib/api';
import { dateTime } from '../lib/format';
import { usePaged } from '../lib/paged';
import { EmptyState, Modal, Notice, Pagination, StatusBadge } from './ui';

type Report = {
  id: string; property_id: string; reason: string; details: string; contact: string | null; status: string; resolution_note: string | null; created_at: string; resolved_at: string | null;
  title: string; slug: string; property_state: string; locality: string; owner_name: string; owner_phone: string | null; owner_email: string;
  reporter_name: string | null; reporter_email: string | null; resolved_by_email: string | null; open_for_listing: number;
};

export const REPORT_REASONS: Record<string, string> = {
  FAKE: 'Fake or not the owner', SCAM: 'Asked for money / scam', SOLD: 'Already sold or rented', WRONG_DETAILS: 'Wrong price or details', DUPLICATE: 'Duplicate listing', OTHER: 'Something else',
};

/** Listings reported by visitors: check, call the owner, then resolve or dismiss. */
export function AdminReports({ onOpenListing, onChanged, refreshKey }: { onOpenListing: (id: string) => void; onChanged: () => unknown; refreshKey: number }) {
  const { token } = useAuth();
  const [status, setStatus] = useState('OPEN'), [page, setPage] = useState(1), [reload, setReload] = useState(0);
  const { data, loading, error } = usePaged<Report>('/v1/manage/reports', { status, page, limit: 20 }, token, refreshKey + reload);
  const [closing, setClosing] = useState<{ report: Report; status: 'RESOLVED' | 'DISMISSED' } | null>(null);
  const [note, setNote] = useState(''), [busy, setBusy] = useState(false), [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const update = async (report: Report, next: string, text = '') => {
    setBusy(true); setMessage(null);
    try {
      await api(`/v1/manage/reports/${report.id}`, { method: 'PATCH', body: JSON.stringify({ status: next, note: text }) }, (await token()) ?? undefined);
      setMessage({ tone: 'success', text: next === 'OPEN' ? 'Report reopened.' : next === 'RESOLVED' ? 'Report marked resolved.' : 'Report dismissed.' });
      setClosing(null); setNote(''); setReload((n) => n + 1); onChanged();
    } catch (e) { setMessage({ tone: 'error', text: errorMessage(e) }); } finally { setBusy(false); }
  };

  return (
    <section className="space-y-5">
      <p className="text-sm text-muted">Visitors use <b>Report this listing</b> on a property page. Open the listing to check it, call the owner, then archive or edit it if needed and mark the report resolved. Dismiss reports that are not genuine.</p>
      {message && <Notice tone={message.tone} onDismiss={() => setMessage(null)}>{message.text}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex gap-2" role="group" aria-label="Report status">
        {[['OPEN', 'Open'], ['RESOLVED', 'Resolved'], ['DISMISSED', 'Dismissed'], ['', 'All']].map(([value, label]) => (
          <button key={label} type="button" aria-pressed={status === value} onClick={() => { setStatus(value!); setPage(1); }} className="rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-muted aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white">{label}</button>
        ))}
      </div>
      {loading && !data ? <p className="text-muted"><span className="spinner" /> Loading reports…</p> : data?.items.length ? (
        <ul className="space-y-3">{data.items.map((r) => {
          const digits = (r.owner_phone || '').replace(/\D/g, '');
          return (
            <li key={r.id} className={`rounded-2xl border bg-white p-5 ${r.status === 'OPEN' ? 'border-danger/30' : 'border-line'}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2"><span className="badge badge-danger"><Flag />{REPORT_REASONS[r.reason] ?? r.reason}</span><StatusBadge value={r.status} />{r.open_for_listing > 1 && r.status === 'OPEN' && <span className="badge badge-warning">{r.open_for_listing} open reports on this listing</span>}</p>
                  <button type="button" className="mt-2 block text-left font-bold text-sky hover:underline" onClick={() => onOpenListing(r.property_id)}>{r.title}</button>
                  <p className="text-sm text-muted">{r.locality} · listing <StatusBadge value={r.property_state} /> · reported {dateTime(r.created_at)}</p>
                </div>
              </div>
              {r.details && <p className="mt-3 whitespace-pre-line rounded-xl bg-canvas p-3 text-[15px]">{r.details}</p>}
              <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                <div><dt className="font-semibold text-muted">Owner</dt><dd>{r.owner_name} · {r.owner_email}{r.owner_phone && <> · <a className="link" href={`tel:+91${digits}`}><Phone className="inline size-3.5" /> +91 {r.owner_phone}</a></>}</dd></div>
                <div><dt className="font-semibold text-muted">Reported by</dt><dd>{r.reporter_name ? `${r.reporter_name} · ${r.reporter_email}` : 'Visitor (not signed in)'}{r.contact && <> · contact: {r.contact}</>}</dd></div>
                {r.status !== 'OPEN' && <div className="sm:col-span-2"><dt className="font-semibold text-muted">{r.status === 'RESOLVED' ? 'Resolved' : 'Dismissed'}</dt><dd>{r.resolution_note || 'No note'} · {r.resolved_by_email} · {r.resolved_at ? dateTime(r.resolved_at) : ''}</dd></div>}
              </dl>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => onOpenListing(r.property_id)}>Open listing</button>
                {r.status === 'OPEN' ? <>
                  <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => { setNote(''); setClosing({ report: r, status: 'RESOLVED' }); }}>Mark resolved</button>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { setNote(''); setClosing({ report: r, status: 'DISMISSED' }); }}>Dismiss</button>
                </> : <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void update(r, 'OPEN')}>Reopen</button>}
              </div>
            </li>
          );
        })}</ul>
      ) : <div className="rounded-2xl border border-line bg-white"><EmptyState icon={Flag} title={status === 'OPEN' ? 'No open reports' : 'No reports here'}>Reports from visitors appear here.</EmptyState></div>}
      {data && <Pagination page={page} total={data.total} pageSize={20} onPage={setPage} />}
      {closing && (
        <Modal title={closing.status === 'RESOLVED' ? 'Mark report resolved' : 'Dismiss report'} description={closing.report.title} onClose={() => { if (!busy) setClosing(null); }}
          footer={<><button type="button" className="btn btn-outline" disabled={busy} onClick={() => setClosing(null)}>Cancel</button><button type="button" className="btn btn-primary" disabled={busy} onClick={() => void update(closing.report, closing.status, note.trim())}>{busy && <span className="spinner" />}{closing.status === 'RESOLVED' ? 'Mark resolved' : 'Dismiss'}</button></>}>
          <label><span className="label">Note for the team (optional)</span><textarea className="field" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={closing.status === 'RESOLVED' ? 'e.g. Called the owner; listing archived as sold.' : 'e.g. Checked with the owner; details are correct.'} /></label>
        </Modal>
      )}
    </section>
  );
}

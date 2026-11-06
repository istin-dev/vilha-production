import { Flag } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../AuthContext';
import { api, errorMessage } from '../lib/api';
import { Turnstile, turnstileEnabled } from './Turnstile';
import { Modal, Notice } from './ui';

const REASONS: [string, string][] = [
  ['SCAM', 'Asked for money before a visit / looks like a scam'],
  ['FAKE', 'Fake listing or not the real owner'],
  ['SOLD', 'Already sold or rented'],
  ['WRONG_DETAILS', 'Wrong price, photos or details'],
  ['DUPLICATE', 'Same property listed more than once'],
  ['OTHER', 'Something else'],
];

/** "Report this listing": visitors flag scams, sold properties or wrong details for the Vilha team. */
export function ReportListing({ propertyId }: { propertyId: string }) {
  const { user, token } = useAuth();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(''), [details, setDetails] = useState(''), [contact, setContact] = useState(''), [captcha, setCaptcha] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [done, setDone] = useState(false);
  const needsCaptcha = !user && turnstileEnabled;
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      await api(`/v1/properties/${encodeURIComponent(propertyId)}/reports`, { method: 'POST', body: JSON.stringify({ reason, details: details.trim(), contact: contact.trim() || undefined, turnstileToken: captcha || undefined }) }, user ? (await token()) ?? undefined : undefined);
      setDone(true);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  const close = () => { if (busy) return; setOpen(false); if (done) { setDone(false); setReason(''); setDetails(''); setContact(''); } };
  return (
    <>
      <button type="button" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-danger" onClick={() => setOpen(true)}><Flag className="size-4" />Report this listing</button>
      {open && (
        <Modal title={done ? 'Thank you' : 'Report this listing'} description={done ? undefined : 'Tell the Vilha team what is wrong. The owner is not told who reported it.'} onClose={close}
          footer={done ? <button type="button" className="btn btn-primary" onClick={close}>Close</button> : undefined}>
          {done ? (
            <Notice tone="success">Your report was sent. Our team will check this listing. Never pay any advance before visiting a property and checking its documents.</Notice>
          ) : (
            <form className="grid gap-4" onSubmit={submit}>
              {error && <Notice tone="error">{error}</Notice>}
              <fieldset><legend className="label">What is the problem?</legend>
                <div className="mt-2 grid gap-2">{REASONS.map(([value, label]) => (
                  <label key={value} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm ${reason === value ? 'border-ink bg-canvas' : 'border-line'}`}>
                    <input type="radio" name="report-reason" className="size-4" required checked={reason === value} onChange={() => setReason(value)} />{label}
                  </label>
                ))}</div>
              </fieldset>
              <label><span className="label">Details {reason === 'OTHER' ? '' : '(optional)'}</span><textarea className="field" maxLength={1000} required={reason === 'OTHER'} minLength={reason === 'OTHER' ? 10 : undefined} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="e.g. The person asked me to pay ₹5,000 to book a visit." /></label>
              {!user && <label><span className="label">Your phone or email (optional)</span><input className="field" maxLength={120} value={contact} onChange={(e) => setContact(e.target.value)} placeholder="So we can follow up if needed" /></label>}
              {needsCaptcha && <Turnstile onToken={setCaptcha} />}
              <div className="flex justify-end gap-2"><button type="button" className="btn btn-outline" disabled={busy} onClick={close}>Cancel</button><button className="btn btn-danger" disabled={busy || !reason || (needsCaptcha && !captcha)}>{busy && <span className="spinner" />}Send report</button></div>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}

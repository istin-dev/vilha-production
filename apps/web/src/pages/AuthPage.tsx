import { CheckCircle2, Eye, EyeOff, Mail } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { authErrorMessage, useAuth } from '../AuthContext';
import { Brand } from '../components/Brand';
import { Notice } from '../components/ui';
import { firebaseConfigured } from '../firebase';
import { useConfig, usePageMeta } from '../lib/hooks';
import { pendingReferral } from '../lib/referral';

type Mode = 'login' | 'register' | 'reset';

const copy: Record<Mode, { title: string; subtitle: string; meta: string }> = {
  login: { title: 'Welcome back', subtitle: 'Sign in to see saved properties, enquiries and your listings.', meta: 'Sign in' },
  register: { title: 'Create your account', subtitle: 'Save properties, see free-to-view properties in full and list your own property.', meta: 'Create an account' },
  reset: { title: 'Reset your password', subtitle: 'Enter your account email and we’ll send you a reset link.', meta: 'Reset password' },
};

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
      <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.24 1.4-1.66 4.1-5.5 4.1-3.31 0-6-2.74-6-6.2s2.69-6.2 6-6.2c1.88 0 3.14.8 3.86 1.49l2.63-2.54C16.86 3.2 14.65 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.66 0 9.41-3.98 9.41-9.58 0-.64-.07-1.13-.16-1.62H12z" />
    </svg>
  );
}

export function AuthPage({ mode = 'login' }: { mode?: Mode }) {
  const { ownerPackEnabled } = useConfig();
  const { user, profile, loading, accountError, signIn, register, resetPassword, google } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const inviteCode = (new URLSearchParams(location.search).get('ref')?.toUpperCase().match(/^VILHA[A-Z0-9]{4,9}$/)?.[0]) || pendingReferral();
  const from = (location.state as { from?: string } | null)?.from || '/dashboard';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  usePageMeta(copy[mode].meta, undefined, { noindex: true });

  useEffect(() => { setError(''); setResetSent(false); }, [mode]);
  useEffect(() => {
    if (!loading && user && profile && mode !== 'reset') navigate(from, { replace: true });
  }, [loading, user, profile, mode, from, navigate]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'reset') {
        await resetPassword(email);
        setResetSent(true);
      } else if (mode === 'register') {
        await register(name, email, password);
      } else {
        await signIn(email, password);
      }
    } catch (err) {
      // With email enumeration protection, reset requests always appear to succeed.
      if (mode === 'reset' && (err as { code?: string }).code === 'auth/user-not-found') setResetSent(true);
      else setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const withGoogle = async () => {
    setError('');
    setBusy(true);
    try {
      await google();
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-[calc(100dvh-var(--header-height))] lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-ink lg:block">
        <img src="/hero-1600.jpg" alt="" className="absolute inset-0 size-full object-cover opacity-45" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/60 to-ink/20" />
        <div className="relative flex h-full flex-col justify-end p-12 text-white">
          <Brand inverse tagline />
          <h2 className="mt-8 max-w-md text-4xl font-extrabold leading-tight !text-white">Property, without the runaround.</h2>
          <ul className="mt-6 space-y-3 text-white/80">
            {['Talk directly to property owners', 'Save and compare your shortlist', ownerPackEnabled ? 'List your own property' : 'List your own property for free'].map((item) => (
              <li key={item} className="flex items-center gap-3"><CheckCircle2 className="size-5 text-[#5fe0c8]" />{item}</li>
            ))}
          </ul>
        </div>
      </div>

      <div className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-[420px]">
          <h1 className="text-3xl font-extrabold">{copy[mode].title}</h1>
          <p className="mt-2 text-[15px] text-muted">{copy[mode].subtitle}</p>

          {!firebaseConfigured && <Notice tone="warning" className="mt-6">Sign-in is not configured in this environment.</Notice>}
          {mode === 'register' && inviteCode && <Notice tone="success" className="mt-6">You were invited by a Vilha owner (code <strong>{inviteCode}</strong>). Create your account to join. It’s free to list your property.</Notice>}
          {accountError && mode !== 'reset' && <Notice tone="error" className="mt-6">{accountError}</Notice>}
          {error && <Notice tone="error" className="mt-6">{error}</Notice>}

          {resetSent ? (
            <div className="mt-8 rounded-2xl border border-line bg-white p-6 text-center">
              <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-brand-soft text-brand-strong"><Mail /></span>
              <h2 className="mt-4 text-lg font-bold">Check your inbox</h2>
              <p className="mt-2 text-sm text-muted">If an account exists for <strong>{email}</strong>, a password reset link is on its way. Check your spam folder too.</p>
              <Link to="/login" className="btn btn-primary btn-block mt-6">Back to sign in</Link>
            </div>
          ) : (
            <>
              {mode !== 'reset' && (
                <>
                  <button type="button" className="btn btn-outline btn-lg btn-block mt-8" onClick={withGoogle} disabled={busy || !firebaseConfigured}>
                    <GoogleIcon />Continue with Google
                  </button>
                  <div className="my-6 flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-subtle">
                    <span className="h-px flex-1 bg-line" />or with email<span className="h-px flex-1 bg-line" />
                  </div>
                </>
              )}
              <form onSubmit={submit} className={`grid gap-4 ${mode === 'reset' ? 'mt-8' : ''}`} noValidate={false}>
                {mode === 'register' && (
                  <label>
                    <span className="label">Full name</span>
                    <input className="field" autoComplete="name" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
                  </label>
                )}
                <label>
                  <span className="label">Email address</span>
                  <input className="field" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                </label>
                {mode !== 'reset' && (
                  <div>
                    <div className="flex items-center justify-between">
                      <label htmlFor="password" className="label">Password</label>
                      {mode === 'login' && <Link to="/reset-password" className="mb-1.5 text-sm font-semibold text-brand-strong hover:underline">Forgot password?</Link>}
                    </div>
                    <span className="relative block">
                      <input id="password" className="field pr-12" type={show ? 'text' : 'password'} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} required minLength={mode === 'register' ? 8 : 6} value={password} onChange={(e) => setPassword(e.target.value)} />
                      <button type="button" className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-lg text-muted hover:text-ink" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>
                        {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
                      </button>
                    </span>
                    {mode === 'register' && <span className="help">At least 8 characters.</span>}
                  </div>
                )}
                {mode === 'register' && (
                  <p className="text-xs leading-relaxed text-muted">
                    By creating an account you agree to the <Link to="/terms" className="link">Terms of use</Link> and <Link to="/privacy" className="link">Privacy policy</Link>.
                  </p>
                )}
                <button className="btn btn-primary btn-lg btn-block" disabled={busy || !firebaseConfigured}>
                  {busy && <span className="spinner" />}
                  {mode === 'login' ? 'Sign in' : mode === 'register' ? 'Create account' : 'Send reset link'}
                </button>
              </form>
              <p className="mt-6 text-center text-[15px] text-muted">
                {mode === 'login' && <>New to Vilha? <Link to="/register" state={location.state} className="link">Create an account</Link></>}
                {mode === 'register' && <>Already have an account? <Link to="/login" state={location.state} className="link">Sign in</Link></>}
                {mode === 'reset' && <>Remembered it? <Link to="/login" className="link">Back to sign in</Link></>}
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

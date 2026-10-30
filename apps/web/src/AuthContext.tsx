import { createContext, useCallback, useContext, useEffect, useMemo, useState, useRef, type ReactNode } from 'react';
import {
  EmailAuthProvider, getMultiFactorResolver, TotpMultiFactorGenerator, reauthenticateWithCredential, reauthenticateWithPopup, getRedirectResult, type MultiFactorError, type MultiFactorResolver, GoogleAuthProvider, createUserWithEmailAndPassword, onAuthStateChanged, sendEmailVerification, sendPasswordResetEmail,
  signInWithEmailAndPassword, signInWithPopup, signInWithRedirect, signOut, updateProfile, type User,
} from '@firebase/auth';
import { auth } from './firebase';
import {clearPrivateDrafts} from './lib/privateDrafts';
import {Modal,Notice} from './components/ui';
import { api, ApiError } from './lib/api';
import type { AccessSummary, UserProfile } from './types';

type AuthValue = {
  user: User | null;
  profile: UserProfile | null;
  /** True until Firebase has restored the session and the Vilha profile has loaded. */
  loading: boolean;
  /** Set when the API rejected the account (for example a blocked user). */
  accountError: string;
  /** Plan/free-access summary for the signed-in member (null when signed out or not loaded yet). */
  access: AccessSummary | null;
  /** True while the plan summary is being fetched (or the session is still being restored). */
  accessLoading: boolean;
  refreshAccess: () => Promise<void>;
  token: () => Promise<string | undefined>;
  refresh: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  google: () => Promise<void>;
  logout: () => Promise<void>;
  resendVerification: () => Promise<void>;
  reauthenticate: (password?:string) => Promise<void>;
};

const Context = createContext<AuthValue | null>(null);
export class MfaChallengePending extends Error {readonly code='MFA_CHALLENGE_PENDING';}

const firebaseMessages: Record<string, string> = {
  'auth/requires-recent-login': 'Enter your current password and confirm sign-in again, then restart authenticator setup.',
  'auth/unverified-email': 'Verify your email, then refresh Account security before adding an authenticator.',
  'auth/invalid-verification-code': 'The code is incorrect or expired. Enter the latest six-digit code from your authenticator app and check that your phone time is automatic.',
  'auth/session-expired': 'Authenticator setup expired. Cancel setup and add the authenticator again.',
  'auth/unsupported-first-factor': 'This sign-in method cannot add an authenticator. Sign in with email/password or Google.',
  'auth/invalid-credential': 'The email or password is incorrect.',
  'auth/wrong-password': 'The email or password is incorrect.',
  'auth/user-not-found': 'The email or password is incorrect.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/email-already-in-use': 'An account already exists with this email. Try signing in instead.',
  'auth/weak-password': 'Choose a stronger password with at least 8 characters.',
  'auth/too-many-requests': 'Too many attempts. Please wait a few minutes and try again.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
  'auth/popup-closed-by-user': 'Google sign-in was closed before it finished.',
  'auth/cancelled-popup-request': 'Google sign-in was cancelled.',
  'auth/user-disabled': 'This account has been disabled. Contact Vilha support.',
  'auth/operation-not-allowed': 'This sign-in method is not enabled yet.',
  'auth/unauthorized-domain': 'Sign-in is not enabled for this web address yet.',
};

export function authErrorMessage(error: unknown) {
  const code = (error as { code?: string })?.code;
  if (code && firebaseMessages[code]) return firebaseMessages[code];
  return error instanceof Error ? error.message.replace(/^Firebase:\s*/, '').replace(/\s*\(auth\/[^)]+\)\.?$/, '') : 'Sign-in failed. Please try again.';
}

function requireAuth() {
  if (!auth) throw new Error('Sign-in is not configured for this environment.');
  return auth;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(Boolean(auth));
  const [accountError, setAccountError] = useState('');
  const [access, setAccess] = useState<AccessSummary | null>(null);
  const [accessLoading, setAccessLoading] = useState(Boolean(auth));
  const [mfaResolver,setMfaResolver]=useState<MultiFactorResolver|null>(null);
  const [mfaCode,setMfaCode]=useState(''),[mfaError,setMfaError]=useState(''),[mfaBusy,setMfaBusy]=useState(false);
  const previousIdentity=useRef<string|null|undefined>(undefined);
  const handleIdentityError=useCallback((error:unknown)=>{
    if((error as {code?:string}).code==='auth/multi-factor-auth-required'){setMfaResolver(getMultiFactorResolver(requireAuth(),error as MultiFactorError));setMfaCode('');setMfaError('');throw new MfaChallengePending('Enter your authenticator code to finish signing in.');}
    throw error;
  },[]);

  const accessRequest=useRef<{uid:string;promise:Promise<void>}|null>(null);
  const loadAccess = useCallback(async (next: User) => {
    if(accessRequest.current?.uid===next.uid)return accessRequest.current.promise;
    setAccessLoading(true);
    const promise=(async()=>{
      try {
        const result=await api<AccessSummary>('/v1/me/access', {cache:'no-store',signal:AbortSignal.timeout(10000)}, await next.getIdToken());
        if(auth?.currentUser?.uid===next.uid)setAccess(result);
      } catch {
        if(auth?.currentUser?.uid===next.uid)setAccess(null);
      } finally {
        if(auth?.currentUser?.uid===next.uid)setAccessLoading(false);
        if(accessRequest.current?.uid===next.uid)accessRequest.current=null;
      }
    })();
    accessRequest.current={uid:next.uid,promise};
    return promise;
  }, []);

  const loadProfile = useCallback(async (next: User) => {
    try {
      setProfile(await api<UserProfile>('/v1/me', {}, await next.getIdToken()));
      // Wait for the plan too, so pages never briefly show the free plan to a paying member.
      await loadAccess(next);
      setAccountError('');
    } catch (error) {
      setProfile(null);
      setAccess(null);
      setAccessLoading(false);
      if (error instanceof ApiError && error.status === 401) {
        // Blocked or revoked sessions: sign out locally so the UI does not look signed in.
        setAccountError('Your session has ended or this account is restricted. Sign in again or contact support.');
        clearPrivateDrafts();
        if (auth) await signOut(auth);
      } else {
        setAccountError(error instanceof Error ? error.message : 'Could not load your account.');
      }
    }
  }, [loadAccess]);

  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, async (next) => {
      setLoading(true);
      if(!next||previousIdentity.current!==undefined&&previousIdentity.current!==next.uid)clearPrivateDrafts();
      if(previousIdentity.current!==next?.uid){setAccess(null);setProfile(null);}
      previousIdentity.current=next?.uid??null;
      setUser(next);
      if (next) await loadProfile(next);
      else {
        setProfile(null);
        setAccess(null);
        setAccessLoading(false);
      }
      setLoading(false);
    });
  }, [loadProfile]);

  useEffect(()=>{if(auth)void getRedirectResult(auth).catch(error=>{try{handleIdentityError(error);}catch(e){setAccountError(authErrorMessage(e));}});},[handleIdentityError]);

  useEffect(()=>{
    if(!user)return;
    const expiries=(access?.packages??[]).map(p=>p.expiresAt)
      .filter((value):value is string=>Boolean(value)).map(value=>new Date(value).getTime()).filter(value=>value>Date.now());
    const timer=expiries.length?window.setTimeout(()=>void loadAccess(user),Math.min(2147483647,Math.max(100,Math.min(...expiries)-Date.now()+100))):null;
    const focus=()=>void loadAccess(user);
    window.addEventListener('focus',focus);
    return ()=>{if(timer!==null)clearTimeout(timer);window.removeEventListener('focus',focus)};
  },[user,access,loadAccess]);

  // Admin adjustments and payments in another tab become visible without navigation.
  useEffect(()=>{
    if(!user)return;
    const update=()=>{if(document.visibilityState==='visible')void loadAccess(user);};
    const timer=window.setInterval(update,25000);
    document.addEventListener('visibilitychange',update);
    return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',update);};
  },[user,loadAccess]);

  const value = useMemo<AuthValue>(() => ({
    user,
    profile,
    loading,
    accountError,
    access,
    accessLoading: loading || accessLoading,
    refreshAccess: async () => {
      const current=auth?.currentUser;if(!current)return;
      // A mutation may finish while an older balance read is still in flight.
      // Wait for that read, then fetch the post-mutation balance instead of reusing it.
      if(accessRequest.current?.uid===current.uid)await accessRequest.current.promise;
      if(auth?.currentUser?.uid===current.uid)await loadAccess(current);
    },
    token: async () => (auth?.currentUser ? auth.currentUser.getIdToken() : undefined),
    refresh: async () => {
      if (auth?.currentUser) {await auth.currentUser.reload();await auth.currentUser.getIdToken(true);await loadProfile(auth.currentUser);}
    },
    signIn: async (email, password) => {
      setAccountError('');
      try{await signInWithEmailAndPassword(requireAuth(), email.trim(), password);}catch(error){handleIdentityError(error);}
    },
    register: async (name, email, password) => {
      setAccountError('');
      const credential = await createUserWithEmailAndPassword(requireAuth(), email.trim(), password);
      await updateProfile(credential.user, { displayName: name.trim() });
      // The API row may already exist with a placeholder name, so store the chosen name explicitly.
      await api('/v1/me/profile', { method: 'PATCH', body: JSON.stringify({ name: name.trim() }) }, await credential.user.getIdToken(true)).catch(() => undefined);
      await loadProfile(credential.user);
      void sendEmailVerification(credential.user).catch(() => undefined);
    },
    resetPassword: async (email) => {
      await sendPasswordResetEmail(requireAuth(), email.trim());
    },
    google: async () => {
      setAccountError('');
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        await signInWithPopup(requireAuth(), provider);
      } catch (error) {
        if ((error as { code?: string }).code === 'auth/popup-blocked') await signInWithRedirect(requireAuth(), provider);
        else handleIdentityError(error);
      }
    },
    logout: async () => {
      clearPrivateDrafts();
      try{if (auth) await signOut(auth);}finally{clearPrivateDrafts();}
    },
    resendVerification: async()=>{if(auth?.currentUser)await sendEmailVerification(auth.currentUser);},
    reauthenticate: async(password)=>{
      const current=requireAuth().currentUser;if(!current)throw new Error('Sign in again.');
      try{
        if(current.providerData.some(p=>p.providerId==='password')){if(!password)throw new Error('Enter your current password.');await reauthenticateWithCredential(current,EmailAuthProvider.credential(current.email!,password));}
        else await reauthenticateWithPopup(current,new GoogleAuthProvider());
        await current.getIdToken(true);await loadProfile(current);
      }catch(error){handleIdentityError(error);}
    },
  }), [user, profile, loading, accountError, access, accessLoading, loadProfile, loadAccess,handleIdentityError]);

  const finishMfa=async()=>{
    if(!mfaResolver)return;setMfaBusy(true);setMfaError('');
    try{const hint=mfaResolver.hints.find(h=>h.factorId===TotpMultiFactorGenerator.FACTOR_ID);if(!hint)throw new Error('This account needs its configured recovery method. Contact your account administrator.');
      const result=await mfaResolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(hint.uid,mfaCode));
      await result.user.getIdToken(true);await loadProfile(result.user);setMfaResolver(null);setMfaCode('');setAccountError('');
    }catch(error){setMfaError(authErrorMessage(error));}finally{setMfaBusy(false);}
  };
  return <Context.Provider value={value}>{children}{mfaResolver&&<Modal title="Two-step verification" onClose={()=>{if(!mfaBusy){setMfaResolver(null);setMfaCode('');}}}>
    <form onSubmit={e=>{e.preventDefault();void finishMfa();}}><p className="text-sm text-muted">Enter the six-digit code from your authenticator app.</p>{mfaError&&<Notice tone="error">{mfaError}</Notice>}<label><span className="label">Authenticator code</span><input className="field" autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={mfaCode} onChange={e=>setMfaCode(e.target.value.replace(/\D/g,''))}/></label><button className="btn btn-primary mt-4" disabled={mfaBusy}>Verify and continue</button></form>
  </Modal>}</Context.Provider>;

}

export function useAuth() {
  const value = useContext(Context);
  if (!value) throw new Error('AuthProvider missing');
  return value;
}

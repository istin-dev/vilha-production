import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  GoogleAuthProvider, createUserWithEmailAndPassword, onAuthStateChanged, sendEmailVerification, sendPasswordResetEmail,
  signInWithEmailAndPassword, signInWithPopup, signInWithRedirect, signOut, updateProfile, type User,
} from '@firebase/auth';
import { auth } from './firebase';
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
};

const Context = createContext<AuthValue | null>(null);

const firebaseMessages: Record<string, string> = {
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

  const loadAccess = useCallback(async (next: User) => {
    setAccessLoading(true);
    try {
      setAccess(await api<AccessSummary>('/v1/me/access', {}, await next.getIdToken()));
    } catch {
      setAccess(null);
    } finally {
      setAccessLoading(false);
    }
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
        if (auth) await signOut(auth);
      // Listing drafts can contain a private address; do not retain them after sign-out.
      try {
        for (let index = localStorage.length - 1; index >= 0; index--) {
          const key = localStorage.key(index);
          if (key?.startsWith('vilha-draft-')) localStorage.removeItem(key);
        }
      } catch { /* Sign-out must also work when browser storage is unavailable. */ }
      } else {
        setAccountError(error instanceof Error ? error.message : 'Could not load your account.');
      }
    }
  }, [loadAccess]);

  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, async (next) => {
      setLoading(true);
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

  useEffect(()=>{
    if(!user)return;
    const expiries=(access?.packages??[]).map(p=>p.expiresAt)
      .filter((value):value is string=>Boolean(value)).map(value=>new Date(value).getTime()).filter(value=>value>Date.now());
    const timer=expiries.length?window.setTimeout(()=>void loadAccess(user),Math.min(2147483647,Math.max(100,Math.min(...expiries)-Date.now()+100))):null;
    const focus=()=>void loadAccess(user);
    window.addEventListener('focus',focus);
    return ()=>{if(timer!==null)clearTimeout(timer);window.removeEventListener('focus',focus)};
  },[user,access,loadAccess]);

  const value = useMemo<AuthValue>(() => ({
    user,
    profile,
    loading,
    accountError,
    access,
    accessLoading: loading || accessLoading,
    refreshAccess: async () => {
      if (auth?.currentUser) await loadAccess(auth.currentUser);
    },
    token: async () => (auth?.currentUser ? auth.currentUser.getIdToken() : undefined),
    refresh: async () => {
      if (auth?.currentUser) await loadProfile(auth.currentUser);
    },
    signIn: async (email, password) => {
      setAccountError('');
      await signInWithEmailAndPassword(requireAuth(), email.trim(), password);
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
        else throw error;
      }
    },
    logout: async () => {
      if (auth) await signOut(auth);
    },
  }), [user, profile, loading, accountError, access, accessLoading, loadProfile, loadAccess]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAuth() {
  const value = useContext(Context);
  if (!value) throw new Error('AuthProvider missing');
  return value;
}

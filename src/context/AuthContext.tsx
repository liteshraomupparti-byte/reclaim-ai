import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { api, setSessionToken } from '@/lib/api';
import { firebaseAuth, googleProvider, isFirebaseConfigured } from '@/lib/firebase';
import { syncUserProfileToFirestore } from '@/lib/firestoreSync';
import type { User } from '@/types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  unreadNotifications: number;
  refreshUser: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  register: (name: string, email: string, password: string, campus?: string) => Promise<User>;
  loginWithGoogle: () => Promise<User | null>;
  sendPasswordReset: (email: string) => Promise<void>;
  demoLogin: (persona?: 'owner' | 'finder') => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatFirebaseError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many login attempts. Please wait a moment and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in window was closed before completing.';
    case 'auth/network-request-failed':
      return 'Network error while connecting. Please check your internet connection.';
    case 'auth/unauthorized-domain':
      return 'This domain is still being authorized for Google sign-in. You can sign in with email right now.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const exchangingRef = useRef(false);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await api.get<{ unreadCount: number }>('/api/notifications');
      setUnreadNotifications(res.unreadCount || 0);
    } catch {
      setUnreadNotifications(0);
    }
  }, []);

  const exchangeFirebaseSession = useCallback(
    async (fbUser: FirebaseUser, extra?: { name?: string; campus?: string }): Promise<User> => {
      const idToken = await fbUser.getIdToken();
      const res = await api.post<{ user: User; token?: string }>('/api/auth/firebase', {
        idToken,
        name: extra?.name || fbUser.displayName || undefined,
        campus: extra?.campus,
      });
      if (res.token) setSessionToken(res.token);
      setUser(res.user);

      // Sync profile to Cloud Firestore in the background
      syncUserProfileToFirestore({
        uid: fbUser.uid,
        name: extra?.name || fbUser.displayName || res.user.name,
        email: fbUser.email || res.user.email,
        campus: extra?.campus || res.user.campus,
        photoURL: fbUser.photoURL || res.user.avatar_url,
      });

      await refreshNotifications();
      return res.user;
    },
    [refreshNotifications]
  );

  const refreshUser = useCallback(async () => {
    try {
      const res = await api.get<{ user: User }>('/api/auth/me');
      setUser(res.user);
      await refreshNotifications();
    } catch {
      // If session expired or serverless cold-started, seamlessly recover from active Firebase user
      if (isFirebaseConfigured && firebaseAuth?.currentUser) {
        try {
          await exchangeFirebaseSession(firebaseAuth.currentUser);
          return;
        } catch {
          // fall through to signed-out state
        }
      }
      setUser(null);
      setUnreadNotifications(0);
    } finally {
      setLoading(false);
    }
  }, [exchangeFirebaseSession, refreshNotifications]);

  useEffect(() => {
    let active = true;

    async function bootstrapAuth() {
      // Complete any pending Google redirect login (mobile browsers)
      if (isFirebaseConfigured && firebaseAuth) {
        try {
          const redirectRes = await getRedirectResult(firebaseAuth);
          if (redirectRes?.user && active) {
            await exchangeFirebaseSession(redirectRes.user);
            if (active) setLoading(false);
            return;
          }
        } catch {
          // ignore redirect errors
        }
      }
      if (active) {
        await refreshUser();
      }
    }

    bootstrapAuth();

    // Keep session alive whenever Firebase Auth restores a persisted user
    if (isFirebaseConfigured && firebaseAuth) {
      const unsub = onAuthStateChanged(firebaseAuth, async (fbUser) => {
        if (!active || !fbUser || exchangingRef.current) return;
        try {
          const me = await api.get<{ user: User }>('/api/auth/me').catch(() => null);
          if (!me?.user && active) {
            exchangingRef.current = true;
            await exchangeFirebaseSession(fbUser).catch(() => {});
            exchangingRef.current = false;
            if (active) setLoading(false);
          }
        } catch {
          exchangingRef.current = false;
        }
      });
      return () => {
        active = false;
        unsub();
      };
    }

    return () => {
      active = false;
    };
  }, [exchangeFirebaseSession, refreshUser]);

  const login = async (email: string, password: string) => {
    if (isFirebaseConfigured && firebaseAuth) {
      try {
        exchangingRef.current = true;
        const cred = await signInWithEmailAndPassword(firebaseAuth, email, password);
        const syncedUser = await exchangeFirebaseSession(cred.user);
        return syncedUser;
      } catch (fbErr) {
        const code = (fbErr as { code?: string })?.code || '';
        // Transparent migration fallback for pre-existing local accounts
        if (code === 'auth/invalid-credential' || code === 'auth/user-not-found' || code === 'auth/wrong-password') {
          try {
            const legacy = await api.post<{ user: User; token?: string }>('/api/auth/login', { email, password });
            if (legacy.token) setSessionToken(legacy.token);
            setUser(legacy.user);
            await refreshNotifications();
            // Quietly migrate into Firebase Auth so future logins work natively
            createUserWithEmailAndPassword(firebaseAuth, email, password)
              .then((c) => updateProfile(c.user, { displayName: legacy.user.name }))
              .catch(() => {});
            return legacy.user;
          } catch {
            throw new Error(formatFirebaseError(fbErr));
          }
        }
        throw new Error(formatFirebaseError(fbErr));
      } finally {
        exchangingRef.current = false;
      }
    }

    const res = await api.post<{ user: User; token?: string }>('/api/auth/login', { email, password });
    if (res.token) setSessionToken(res.token);
    setUser(res.user);
    await refreshNotifications();
    return res.user;
  };

  const register = async (name: string, email: string, password: string, campus?: string) => {
    if (isFirebaseConfigured && firebaseAuth) {
      try {
        exchangingRef.current = true;
        const cred = await createUserWithEmailAndPassword(firebaseAuth, email, password);
        await updateProfile(cred.user, { displayName: name }).catch(() => {});
        const syncedUser = await exchangeFirebaseSession(cred.user, { name, campus });
        return syncedUser;
      } catch (fbErr) {
        throw new Error(formatFirebaseError(fbErr));
      } finally {
        exchangingRef.current = false;
      }
    }

    const res = await api.post<{ user: User; token?: string }>('/api/auth/register', { name, email, password, campus });
    if (res.token) setSessionToken(res.token);
    setUser(res.user);
    await refreshNotifications();
    return res.user;
  };

  const loginWithGoogle = async (): Promise<User | null> => {
    if (!isFirebaseConfigured || !firebaseAuth) {
      throw new Error('Google sign-in is not configured in this environment.');
    }

    try {
      exchangingRef.current = true;
      const result = await signInWithPopup(firebaseAuth, googleProvider);
      const syncedUser = await exchangeFirebaseSession(result.user);
      return syncedUser;
    } catch (fbErr) {
      const code = (fbErr as { code?: string })?.code || '';
      if (code === 'auth/popup-blocked' || code === 'auth/cancelled-popup-request') {
        await signInWithRedirect(firebaseAuth, googleProvider);
        return null;
      }
      throw new Error(formatFirebaseError(fbErr));
    } finally {
      exchangingRef.current = false;
    }
  };

  const sendPasswordReset = async (email: string): Promise<void> => {
    if (isFirebaseConfigured && firebaseAuth) {
      try {
        await sendPasswordResetEmail(firebaseAuth, email);
        return;
      } catch (fbErr) {
        const code = (fbErr as { code?: string })?.code || '';
        // Do not reveal whether an email exists if user-not-found
        if (code === 'auth/user-not-found') return;
        throw new Error(formatFirebaseError(fbErr));
      }
    }
    await api.post('/api/auth/forgot-password', { email });
  };

  const demoLogin = async (persona: 'owner' | 'finder' = 'owner') => {
    const res = await api.post<{ user: User; token?: string }>('/api/auth/demo-login', { persona });
    if (res.token) setSessionToken(res.token);
    setUser(res.user);
    await refreshNotifications();
    return res.user;
  };

  const logout = async () => {
    if (isFirebaseConfigured && firebaseAuth) {
      await signOut(firebaseAuth).catch(() => {});
    }
    await api.post('/api/auth/logout').catch(() => {});
    setSessionToken(null);
    setUser(null);
    setUnreadNotifications(0);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        unreadNotifications,
        refreshUser,
        refreshNotifications,
        login,
        register,
        loginWithGoogle,
        sendPasswordReset,
        demoLogin,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

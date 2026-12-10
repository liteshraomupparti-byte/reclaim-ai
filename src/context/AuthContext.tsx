import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, setSessionToken } from '@/lib/api';
import type { User } from '@/types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  unreadNotifications: number;
  refreshUser: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  register: (name: string, email: string, password: string, campus?: string) => Promise<User>;
  demoLogin: (persona?: 'owner' | 'finder') => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await api.get<{ unreadCount: number }>('/api/notifications');
      setUnreadNotifications(res.unreadCount || 0);
    } catch {
      setUnreadNotifications(0);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await api.get<{ user: User }>('/api/auth/me');
      setUser(res.user);
      await refreshNotifications();
    } catch {
      setUser(null);
      setUnreadNotifications(0);
    } finally {
      setLoading(false);
    }
  }, [refreshNotifications]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (email: string, password: string) => {
    const res = await api.post<{ user: User; token?: string }>('/api/auth/login', { email, password });
    if (res.token) setSessionToken(res.token);
    setUser(res.user);
    await refreshNotifications();
    return res.user;
  };

  const register = async (name: string, email: string, password: string, campus?: string) => {
    const res = await api.post<{ user: User; token?: string }>('/api/auth/register', { name, email, password, campus });
    if (res.token) setSessionToken(res.token);
    setUser(res.user);
    await refreshNotifications();
    return res.user;
  };

  const demoLogin = async (persona: 'owner' | 'finder' = 'owner') => {
    const res = await api.post<{ user: User; token?: string }>('/api/auth/demo-login', { persona });
    if (res.token) setSessionToken(res.token);
    setUser(res.user);
    await refreshNotifications();
    return res.user;
  };

  const logout = async () => {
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

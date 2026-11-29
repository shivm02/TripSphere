'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch } from './api';

export type UserRole = 'TRAVELER' | 'PROPERTY_MANAGER' | 'SUPPORT_AGENT' | 'ADMIN';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  role: UserRole;
}

interface AuthContextValue {
  user: AuthUser | null;
  accessToken: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (payload: { email: string; password: string; fullName: string; role?: 'TRAVELER' | 'PROPERTY_MANAGER' }) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const STORAGE_KEY = 'tripsphere_auth_v1';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.accessToken && parsed.user) {
          setAccessToken(parsed.accessToken);
          setRefreshToken(parsed.refreshToken || null);
          setUser(parsed.user);
        }
      }
    } catch {}
    setLoading(false);
  }, []);

  const persist = (u: AuthUser, at: string, rt: string) => {
    setUser(u);
    setAccessToken(at);
    setRefreshToken(rt);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ user: u, accessToken: at, refreshToken: rt }));
  };

  const login = async (email: string, password: string) => {
    const res = await apiFetch<{ user: AuthUser; accessToken: string; refreshToken: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    persist(res.user, res.accessToken, res.refreshToken);
    return res.user;
  };

  const register = async (payload: { email: string; password: string; fullName: string; role?: 'TRAVELER' | 'PROPERTY_MANAGER' }) => {
    const res = await apiFetch<{ user: AuthUser; accessToken: string; refreshToken: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    persist(res.user, res.accessToken, res.refreshToken);
    return res.user;
  };

  const logout = async () => {
    if (accessToken) {
      await apiFetch('/auth/logout', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({ refreshToken }),
      }).catch(() => {});
    }
    setUser(null);
    setAccessToken(null);
    setRefreshToken(null);
    localStorage.removeItem(STORAGE_KEY);
  };

  return (
    <AuthContext.Provider value={{ user, accessToken, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

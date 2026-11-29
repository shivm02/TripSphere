'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { ApiError } from '@/lib/api';

const DEMO_ACCOUNTS = [
  { label: 'Traveler', email: 'traveler@tripsphere.io', note: 'Search, hold, book, cancel' },
  { label: 'Property Manager', email: 'manager@tripsphere.io', note: 'Manage room inventory & rates' },
  { label: 'Support Agent', email: 'support@tripsphere.io', note: 'Cross-booking support & lookup' },
  { label: 'Platform Admin', email: 'admin@tripsphere.io', note: 'Health, webhooks & audit logs' },
];

function LoginInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = searchParams.get('next') || '/';
  const { login, register } = useAuth();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('traveler@tripsphere.io');
  const [password, setPassword] = useState('TripSphere2026!');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'TRAVELER' | 'PROPERTY_MANAGER'>('TRAVELER');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register({ email, password, fullName, role });
      }
      router.push(nextUrl);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <div className="rounded-xl border border-hairline bg-white p-7 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-widest text-terracotta">TripSphere Account</p>
        <h1 className="mt-1 font-editorial text-3xl text-espresso">
          {mode === 'login' ? 'Sign in to your account' : 'Create a TripSphere account'}
        </h1>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {mode === 'register' && (
            <>
              <label className="block text-xs font-medium text-slatewarm">
                Full name
                <input value={fullName} onChange={(e) => setFullName(e.target.value)} required className="mt-1 w-full rounded-md border border-hairline px-3 py-2 text-sm text-espresso" />
              </label>
              <label className="block text-xs font-medium text-slatewarm">
                Account role
                <select value={role} onChange={(e) => setRole(e.target.value as 'TRAVELER' | 'PROPERTY_MANAGER')} className="mt-1 w-full rounded-md border border-hairline px-3 py-2 text-sm text-espresso">
                  <option value="TRAVELER">Traveler</option>
                  <option value="PROPERTY_MANAGER">Property Manager</option>
                </select>
              </label>
            </>
          )}

          <label className="block text-xs font-medium text-slatewarm">
            Email address
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="mt-1 w-full rounded-md border border-hairline px-3 py-2 text-sm text-espresso" />
          </label>
          <label className="block text-xs font-medium text-slatewarm">
            Password
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} className="mt-1 w-full rounded-md border border-hairline px-3 py-2 text-sm text-espresso" />
          </label>

          {error && <p role="alert" className="text-xs font-medium text-red-700">{error}</p>}

          <button type="submit" disabled={busy} className="w-full rounded-lg bg-terracotta py-2.5 text-sm font-semibold text-white hover:bg-terracotta-hover disabled:opacity-50">
            {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
          className="mt-4 w-full text-center text-xs text-slatewarm hover:text-espresso"
        >
          {mode === 'login' ? 'Need an account? Register here' : 'Already registered? Sign in'}
        </button>

        {mode === 'login' && (
          <div className="mt-6 border-t border-hairline pt-5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slatewarm">Seeded Evaluation Accounts (Password: TripSphere2026!)</p>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword('TripSphere2026!');
                  }}
                  className="rounded-lg border border-hairline bg-alabaster p-2.5 text-left hover:border-espresso"
                >
                  <p className="text-xs font-semibold text-espresso">{acc.label}</p>
                  <p className="text-[11px] text-slatewarm">{acc.note}</p>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-md px-4 py-14"><div className="h-80 animate-pulse rounded-xl bg-stonewell" /></div>}>
      <LoginInner />
    </Suspense>
  );
}

'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Compass, LogOut, UserCircle2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';

export function Navbar() {
  const pathname = usePathname();
  const { user, logout } = useAuth();

  const linkCls = (href: string) =>
    `text-sm transition-colors ${
      pathname === href
        ? 'text-espresso font-medium underline underline-offset-8 decoration-terracotta decoration-2'
        : 'text-slatewarm hover:text-espresso'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-hairline bg-alabaster/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2.5 text-espresso">
            <Compass className="h-5 w-5 text-terracotta" strokeWidth={1.75} />
            <span className="font-editorial text-2xl tracking-tight">TripSphere</span>
          </Link>

          <nav aria-label="Main navigation" className="hidden items-center gap-6 md:flex">
            <Link href="/" className={linkCls('/')}>Stays</Link>
            <Link href="/trips" className={linkCls('/trips')}>Itineraries &amp; Lookup</Link>
            {(user?.role === 'PROPERTY_MANAGER' || user?.role === 'SUPPORT_AGENT' || user?.role === 'ADMIN') && (
              <Link href="/portal" className={linkCls('/portal')}>Property Portal</Link>
            )}
            {(user?.role === 'ADMIN' || user?.role === 'SUPPORT_AGENT') && (
              <Link href="/admin" className={linkCls('/admin')}>Operations</Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {user ? (
            <>
              <div className="hidden text-right sm:block">
                <p className="text-xs font-medium text-espresso">{user.fullName}</p>
                <p className="text-[11px] uppercase tracking-wider text-slatewarm">{user.role.replace('_', ' ')}</p>
              </div>
              <button
                onClick={() => logout()}
                className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-white px-3 py-1.5 text-xs font-medium text-espresso hover:bg-stonewell"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-md border border-espresso bg-espresso px-3.5 py-1.5 text-xs font-medium text-white hover:bg-espresso/90"
            >
              <UserCircle2 className="h-4 w-4" />
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

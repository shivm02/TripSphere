import type { Metadata } from 'next';
import './globals.css';
import { Providers } from '@/lib/providers';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';

export const metadata: Metadata = {
  title: 'TripSphere — Boutique Stays & Direct Hotel Reservations',
  description:
    'Search curated independent properties, compare transparent rate plans, lock live room inventory, and manage travel itineraries.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,400;6..72,500;6..72,600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-alabaster text-espresso">
        <Providers>
          <Navbar />
          <main className="min-h-[calc(100vh-14rem)]">{children}</main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}

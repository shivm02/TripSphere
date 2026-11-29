import Link from 'next/link';

export function Footer() {
  return (
    <footer className="mt-20 border-t border-hairline bg-stonewell/60">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 text-sm text-slatewarm sm:grid-cols-3 sm:px-6 lg:px-8">
        <div>
          <p className="font-editorial text-xl text-espresso">TripSphere</p>
          <p className="mt-2 max-w-xs leading-relaxed">
            Direct-inventory boutique stays with transactional room locking, transparent tax math, and honest cancellation terms.
          </p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-espresso">Explore</p>
          <ul className="mt-3 space-y-2">
            <li><Link href="/" className="hover:text-espresso">Destination Search</Link></li>
            <li><Link href="/trips" className="hover:text-espresso">Retrieve Itinerary by Reference</Link></li>
            <li><Link href="/portal" className="hover:text-espresso">Hotelier Inventory Portal</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-espresso">Sandbox Notice</p>
          <p className="mt-3 leading-relaxed">
            Payments, email delivery (Mailpit), and external channel sync run in synthetic sandbox mode for technical evaluation.
          </p>
        </div>
      </div>
    </footer>
  );
}

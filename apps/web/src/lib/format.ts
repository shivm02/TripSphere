export function formatMoney(amount: string | number, currency = 'USD'): string {
  const num = typeof amount === 'string' ? Number(amount) : amount;
  if (!Number.isFinite(num)) return `${currency} 0.00`;
  const digits = currency === 'JPY' ? 0 : 2;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(num);
  } catch {
    return `${currency} ${num.toFixed(digits)}`;
  }
}

export function formatShortDate(isoDate: string): string {
  if (!isoDate) return '';
  const dt = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

export function defaultDates(): { checkIn: string; checkOut: string } {
  const now = Date.now();
  const checkIn = new Date(now + 10 * 86400000).toISOString().slice(0, 10);
  const checkOut = new Date(now + 13 * 86400000).toISOString().slice(0, 10);
  return { checkIn, checkOut };
}

export function countNights(checkIn: string, checkOut: string): number {
  const s = new Date(`${checkIn}T00:00:00Z`).getTime();
  const e = new Date(`${checkOut}T00:00:00Z`).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return 0;
  return Math.round((e - s) / 86400000);
}

export function formatPropertyType(raw: string): string {
  const labels: Record<string, string> = {
    boutique_hotel: 'Boutique Hotel',
    ryokan: 'Ryokan',
    villa: 'Private Villa',
    alpine_lodge: 'Alpine Lodge',
    heritage_palace: 'Heritage Palace',
    coastal_retreat: 'Coastal Retreat',
  };
  return labels[raw] || raw.replace(/_/g, ' ');
}

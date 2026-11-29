import { env } from '../config/env';
import { logger } from './logger';

export interface PricingQuotePayload {
  property_id: string;
  room_type_id: string;
  check_in: string;
  check_out: string;
  rooms: number;
  adults: number;
  children: number;
  base_nightly_rate: string;
  currency: string;
  included_occupancy: number;
  extra_adult_fee: string;
  extra_child_fee: string;
  rate_plan_modifier: string;
  promo_code?: string | null;
  tax_rate_pct: string;
  city_fee_per_night: string;
  nightly_overrides?: Record<string, string>;
}

export interface PricingQuoteResult {
  property_id: string;
  room_type_id: string;
  currency: string;
  currency_exponent: number;
  nights: number;
  rooms: number;
  subtotal: string;
  length_of_stay_discount: string;
  promo_discount: string;
  promo_code_applied: string | null;
  taxable_amount: string;
  taxes: string;
  city_fees: string;
  grand_total: string;
  grand_total_minor: number;
  average_nightly_total: string;
  nightly_breakdown: Array<{
    stay_date: string;
    base_rate: string;
    season_label: string;
    season_multiplier: string;
    weekend_applied: boolean;
    rate_plan_modifier: string;
    extra_guest_fee: string;
    room_subtotal: string;
  }>;
  source?: 'python_engine' | 'fallback';
}

export interface CancellationFeePayload {
  policy_type: 'FLEXIBLE' | 'MODERATE' | 'STRICT' | 'NON_REFUNDABLE';
  currency: string;
  check_in: string;
  cancelled_at: string;
  grand_total: string;
  first_night_total: string;
  free_cancel_hours: number;
}

export interface CancellationFeeResult {
  policy_type: string;
  currency: string;
  hours_before_checkin: string;
  cancellation_fee: string;
  refund_amount: string;
  cancellation_fee_minor: number;
  refund_amount_minor: number;
  rule_applied: string;
}

async function fetchWithRetry<T>(path: string, body: unknown, requestId?: string, retries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), env.PRICING_SEARCH_TIMEOUT_MS);
    try {
      const res = await fetch(`${env.PRICING_SEARCH_URL}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(requestId ? { 'X-Request-ID': requestId } : {}) },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`Python service ${path} failed (${res.status}): ${await res.text()}`);
      return (await res.json()) as T;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < retries) await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
    }
  }
  throw lastError;
}

function computeLocalFallbackQuote(p: PricingQuotePayload): PricingQuoteResult {
  const start = new Date(`${p.check_in}T00:00:00Z`);
  const end = new Date(`${p.check_out}T00:00:00Z`);
  const nights = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000));
  const base = Number(p.base_nightly_rate);
  const mod = Number(p.rate_plan_modifier || 1);
  const taxPct = Number(p.tax_rate_pct || 12);
  const cityFeeNight = Number(p.city_fee_per_night || 4);
  const exponent = p.currency === 'JPY' ? 0 : 2;
  const factor = Math.pow(10, exponent);
  const round = (v: number) => Math.round(v * factor) / factor;

  const breakdown = [];
  let subtotal = 0;
  for (let i = 0; i < nights; i++) {
    const d = new Date(start.getTime() + i * 86400000);
    const iso = d.toISOString().slice(0, 10);
    const override = p.nightly_overrides?.[iso];
    const nightlyBase = override ? Number(override) : base;
    const isWeekend = d.getUTCDay() === 5 || d.getUTCDay() === 6;
    const wknd = isWeekend ? 1.15 : 1.0;
    const nightTotal = round(nightlyBase * wknd * mod * p.rooms);
    subtotal = round(subtotal + nightTotal);
    breakdown.push({
      stay_date: iso,
      base_rate: nightlyBase.toFixed(exponent),
      season_label: 'Fallback Standard',
      season_multiplier: '1.00',
      weekend_applied: isWeekend,
      rate_plan_modifier: mod.toFixed(2),
      extra_guest_fee: (0).toFixed(exponent),
      room_subtotal: nightTotal.toFixed(exponent),
    });
  }
  const losPct = nights >= 7 ? 0.1 : nights >= 4 ? 0.05 : 0;
  const losDiscount = round(subtotal * losPct);
  const promoCode = p.promo_code?.trim().toUpperCase() || null;
  const promoPct = promoCode === 'WELCOME10' || promoCode === 'SPRING10' ? 0.1 : 0;
  const promoDiscount = round((subtotal - losDiscount) * promoPct);
  const taxable = round(Math.max(0, subtotal - losDiscount - promoDiscount));
  const taxes = round(taxable * (taxPct / 100));
  const cityFees = round(cityFeeNight * nights * p.rooms);
  const grandTotal = round(taxable + taxes + cityFees);

  return {
    property_id: p.property_id,
    room_type_id: p.room_type_id,
    currency: p.currency,
    currency_exponent: exponent,
    nights,
    rooms: p.rooms,
    subtotal: subtotal.toFixed(exponent),
    length_of_stay_discount: losDiscount.toFixed(exponent),
    promo_discount: promoDiscount.toFixed(exponent),
    promo_code_applied: promoPct > 0 ? promoCode : null,
    taxable_amount: taxable.toFixed(exponent),
    taxes: taxes.toFixed(exponent),
    city_fees: cityFees.toFixed(exponent),
    grand_total: grandTotal.toFixed(exponent),
    grand_total_minor: Math.round(grandTotal * factor),
    average_nightly_total: round(grandTotal / nights).toFixed(exponent),
    nightly_breakdown: breakdown,
    source: 'fallback',
  };
}

export async function requestPricingQuote(payload: PricingQuotePayload, requestId?: string): Promise<PricingQuoteResult> {
  try {
    const res = await fetchWithRetry<PricingQuoteResult>('/v1/pricing/quote', payload, requestId);
    return { ...res, source: 'python_engine' };
  } catch (err) {
    logger.warn('pricing_engine_fallback_engaged', { requestId, reason: err instanceof Error ? err.message : String(err) });
    return computeLocalFallbackQuote(payload);
  }
}

export async function requestCancellationFee(payload: CancellationFeePayload, requestId?: string): Promise<CancellationFeeResult> {
  try {
    return await fetchWithRetry<CancellationFeeResult>('/v1/pricing/cancellation-fee', payload, requestId);
  } catch (err) {
    logger.warn('cancellation_engine_fallback_engaged', { requestId, reason: err instanceof Error ? err.message : String(err) });
    const grand = Number(payload.grand_total);
    const first = Math.min(grand, Number(payload.first_night_total));
    const checkInMs = new Date(`${payload.check_in}T15:00:00Z`).getTime();
    const cancelMs = new Date(payload.cancelled_at).getTime();
    const hoursBefore = (checkInMs - cancelMs) / 3600000;
    let fee = 0;
    let rule = 'Fallback policy rule';
    if (payload.policy_type === 'NON_REFUNDABLE') { fee = grand; rule = 'Non-refundable: 100% charged'; }
    else if (payload.policy_type === 'FLEXIBLE') { fee = hoursBefore >= payload.free_cancel_hours ? 0 : hoursBefore >= 0 ? first : grand; rule = hoursBefore >= payload.free_cancel_hours ? 'Flexible free cancellation' : 'Flexible late penalty'; }
    else if (payload.policy_type === 'MODERATE') { fee = hoursBefore >= 120 ? 0 : hoursBefore >= 48 ? Math.max(first, grand * 0.5) : grand; rule = 'Moderate tiered policy'; }
    else { fee = hoursBefore >= 336 ? grand * 0.1 : hoursBefore >= 168 ? grand * 0.5 : grand; rule = 'Strict tiered policy'; }
    const exponent = payload.currency === 'JPY' ? 0 : 2;
    const factor = Math.pow(10, exponent);
    const feeRounded = Math.round(Math.min(grand, Math.max(0, fee)) * factor) / factor;
    const refundRounded = Math.round((grand - feeRounded) * factor) / factor;
    return {
      policy_type: payload.policy_type,
      currency: payload.currency,
      hours_before_checkin: hoursBefore.toFixed(2),
      cancellation_fee: feeRounded.toFixed(exponent),
      refund_amount: refundRounded.toFixed(exponent),
      cancellation_fee_minor: Math.round(feeRounded * factor),
      refund_amount_minor: Math.round(refundRounded * factor),
      rule_applied: rule,
    };
  }
}

export async function requestSearchRanking(payload: Record<string, unknown>, requestId?: string): Promise<any | null> {
  try {
    return await fetchWithRetry<any>('/v1/search/rank', payload, requestId, 1);
  } catch (err) {
    logger.warn('search_ranking_fallback_engaged', { requestId, reason: err instanceof Error ? err.message : String(err) });
    return null;
  }
}

export async function checkPythonEngineHealth(): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    const res = await fetch(`${env.PRICING_SEARCH_URL}/health`, { signal: controller.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    clearTimeout(timer);
    return false;
  }
}

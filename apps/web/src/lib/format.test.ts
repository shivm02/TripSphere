import { describe, it, expect } from 'vitest';
import { countNights, formatMoney, formatPropertyType } from './format';

describe('format utilities', () => {
  it('formats USD and zero-decimal JPY accurately', () => {
    expect(formatMoney('340.5', 'USD')).toBe('$340.50');
    expect(formatMoney(42500, 'JPY')).toContain('42,500');
  });

  it('computes stay nights accurately and rejects invalid ranges', () => {
    expect(countNights('2026-04-02', '2026-04-07')).toBe(5);
    expect(countNights('2026-04-07', '2026-04-07')).toBe(0);
    expect(countNights('2026-04-09', '2026-04-07')).toBe(0);
  });

  it('maps property types to human labels', () => {
    expect(formatPropertyType('ryokan')).toBe('Ryokan');
    expect(formatPropertyType('heritage_palace')).toBe('Heritage Palace');
  });
});

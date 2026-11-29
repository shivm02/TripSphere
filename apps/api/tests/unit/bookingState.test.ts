import { describe, it, expect } from 'vitest';
import { enumerateStayDates } from '../../src/modules/holds/service';

describe('Stay Date Enumeration & Timezone Boundary Safety (Assessment 12)', () => {
  it('enumerates exact nightly dates across month/year and DST boundaries', () => {
    expect(enumerateStayDates('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
    expect(enumerateStayDates('2026-03-07', '2026-03-10')).toEqual(['2026-03-07', '2026-03-08', '2026-03-09']);
  });
  it('rejects same-day, inverted, or >60 night ranges', () => {
    expect(() => enumerateStayDates('2026-06-10', '2026-06-10')).toThrow();
    expect(() => enumerateStayDates('2026-06-12', '2026-06-10')).toThrow();
    expect(() => enumerateStayDates('2026-01-01', '2026-04-01')).toThrow();
  });
});

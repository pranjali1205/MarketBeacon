import { describe, expect, it } from 'vitest';
import { calculatePriceCoverage, missingDateRanges } from './dataset-coverage.js';

describe('price coverage', () => {
  it('classifies complete, partial, and missing ranges using expected sessions only', () => {
    const complete = calculatePriceCoverage('2026-01-17', '2026-01-21', ['2026-01-20', '2026-01-21']); expect(complete.status).toBe('COMPLETE'); expect(complete.marketNotOpen).toEqual([{ date: '2026-01-17', reason: 'MARKET_NOT_OPEN', type: 'WEEKEND' }, { date: '2026-01-18', reason: 'MARKET_NOT_OPEN', type: 'WEEKEND' }, { date: '2026-01-19', reason: 'MARKET_NOT_OPEN', type: 'MARKET_HOLIDAY' }]);
    const partial = calculatePriceCoverage('2026-01-19', '2026-01-21', ['2026-01-20']); expect(partial).toMatchObject({ status: 'PARTIAL', expectedSessions: 2, availableSessions: 1, missingSessions: 1, coveragePercent: 50 });
    expect(calculatePriceCoverage('2026-01-19', '2026-01-21', []).status).toBe('MISSING');
  });
  it('preserves provider limitations and omits them from retry ranges', () => {
    const reasons = new Map([['2026-01-20', 'DATA_NOT_AVAILABLE_FROM_PROVIDER' as const]]);
    const result = calculatePriceCoverage('2026-01-20', '2026-01-22', ['2026-01-22'], reasons);
    expect(result.missing).toEqual([{ date: '2026-01-20', reason: 'DATA_NOT_AVAILABLE_FROM_PROVIDER' }, { date: '2026-01-21', reason: 'DATA_NOT_REQUESTED' }]);
    expect(missingDateRanges(result)).toEqual([{ startDate: '2026-01-21', endDate: '2026-01-21' }]);
  });
});

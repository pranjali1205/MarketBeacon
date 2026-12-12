import { describe, expect, it } from 'vitest';
import type { HistoricalPrice } from '@market-beacon/shared';
import { calculateHorizonOutcome, maximumDrawdown, simpleReturn } from './outcomes.js';

const series = (closes: number[]): HistoricalPrice[] => closes.map((close, index) => ({ date: `2026-01-${String(index + 1).padStart(2, '0')}`, open: close, high: close, low: close, close, adjustedClose: null, volume: 1 }));
describe('forward outcomes', () => {
  it('calculates simple and benchmark-relative returns', () => { expect(simpleReturn(100, 110)).toBeCloseTo(0.1); const result = calculateHorizonOutcome(series([100,101,102,103,104,110]), 0, series([100,100,100,100,100,105]), 5); expect(result.return).toBeCloseTo(0.1); expect(result.benchmarkReturn).toBeCloseTo(0.05); expect(result.relativeReturn).toBeCloseTo(0.05); expect(result.positive).toBe(true); });
  it('calculates peak-to-trough maximum drawdown including the entry', () => { expect(maximumDrawdown([100,120,90,110])).toBeCloseTo(-0.25); });
  it('uses trading-session offsets rather than calendar days', () => { const prices = series([10,11,12,13,14,15]); prices[1]!.date = '2026-01-05'; prices[5]!.date = '2026-01-12'; expect(calculateHorizonOutcome(prices, 0, prices, 5).return).toBeCloseTo(0.5); });
  it('returns null outcomes when a full horizon is unavailable', () => { expect(calculateHorizonOutcome(series([10,11,12]), 0, series([10,11,12]), 5).return).toBeNull(); });
});

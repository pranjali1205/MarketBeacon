import { describe, expect, it } from 'vitest';
import type { BacktestDataset } from './types.js';
import { runBacktest } from './engine.js';
import { getExpectedTradingSessions } from '../trading-calendar.js';

const dataset = (symbol: string, count: number): BacktestDataset => ({ symbol, fundamentals: [], earnings: [], filings: [], prices: getExpectedTradingSessions('2024-10-01', '2026-12-31').slice(0, count).map((date, index) => ({ date, open: 100 + index, high: 101 + index, low: 99 + index, close: 100 + index, adjustedClose: null, volume: 1 })) });
describe('backtest engine coverage', () => {
  it('honors date boundaries and reports missing fundamentals without fabrication', () => { const data = dataset('TEST', 180); const report = runBacktest([data], dataset('SPY', 180), '2025-01-30', '2025-02-05'); expect(report.availability.TEST!.expectedSessions).toBe(5); expect(report.availability.TEST!.sufficientFundamentals).toBe(0); expect(report.results.every(x => x.classification === 'INSUFFICIENT_DATA')).toBe(true); });
  it('requires a contiguous calendar-derived warm-up and 60-session horizon', () => { const data = dataset('TEST', 180); const benchmark = dataset('SPY', 180); const missingDate = data.prices[80]!.date; data.prices.splice(80, 1); const report = runBacktest([data], benchmark, missingDate, missingDate); expect(report.availability.TEST!.eligibleEvaluationDates).toBe(0); expect(report.availability.TEST!.incomplete[0]).toMatchObject({ evaluationDate: missingDate, status: 'INCOMPLETE_DATA' }); expect(report.availability.TEST!.incomplete[0]!.missingSessions).toContain(missingDate); });
  it('calculates outcomes only when the full window is present', () => { const report = runBacktest([dataset('TEST', 180)], dataset('SPY', 180), '2025-01-02', '2025-02-28'); expect(report.availability.TEST!.completeForwardOutcomes).toBeGreaterThan(0); expect(report.availability.TEST!.insufficientEvaluations).toBe(0); });
});

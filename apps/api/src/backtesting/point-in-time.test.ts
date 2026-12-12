import { describe, expect, it } from 'vitest';
import type { Fundamentals } from '@market-beacon/shared';
import { earningsAvailableOn, filingsAvailableOn, pricesAvailableOn, selectFundamental, stripUnsafeHistoricalValuation } from './point-in-time.js';
import type { PointInTimeFundamental } from './types.js';

const base: Fundamentals = { symbol: 'TEST', asOfDate: '2025-12-31', revenue: 1, revenueGrowth: null, grossProfit: null, grossMargin: null, operatingIncome: null, operatingMargin: null, netIncome: null, eps: null, epsGrowth: null, freeCashFlow: null, cash: null, totalDebt: null, sharesOutstanding: null, peRatio: 12, forwardPe: 10, pegRatio: 1, priceToSales: 2, priceToBook: 3, roe: null, roic: null, debtToEquity: null, marketCap: null };
const item = (availableAt: string, periodEnd = '2025-12-31', source = 'SEC_EDGAR'): PointInTimeFundamental => ({ data: { ...base, asOfDate: periodEnd }, periodEnd, availableAt, source, availabilityRule: source === 'SEC_EDGAR' ? 'FILING_DATE' : 'FETCHED_AT_FALLBACK' });

describe('point-in-time selection', () => {
  it('prevents a later filing from appearing before its availability date', () => { expect(selectFundamental([item('2026-02-15')], '2025-12-31')).toBeNull(); expect(selectFundamental([item('2026-02-15')], '2026-02-15')).not.toBeNull(); });
  it('selects the latest already-public record, not the latest fiscal period', () => { const selected = selectFundamental([item('2025-11-01', '2025-09-30'), item('2026-02-15', '2025-12-31')], '2025-12-01'); expect(selected?.periodEnd).toBe('2025-09-30'); });
  it('excludes future prices at the evaluation boundary', () => { const prices = ['2025-12-30','2025-12-31','2026-01-02'].map(date => ({ date, open: 1, high: 1, low: 1, close: 1, adjustedClose: null, volume: 1 })); expect(pricesAvailableOn(prices, '2025-12-31').map(x => x.date)).toEqual(['2025-12-30','2025-12-31']); });
  it('removes snapshot valuation fields from historical Alpha fundamentals', () => { const safe = stripUnsafeHistoricalValuation(item('2026-01-01', '2025-12-31', 'ALPHA_VANTAGE')); expect(safe?.peRatio).toBeNull(); expect(safe?.revenue).toBe(1); });
  it('uses reported and filing dates for event availability', () => { expect(earningsAvailableOn([{ fiscalDate: '2025-12-31', reportedDate: '2026-02-01', availableAt: '2026-02-01', reportedEps: 1, estimatedEps: 1, source: 'TEST' }], '2026-01-31')).toHaveLength(0); expect(filingsAvailableOn([{ accessionNumber: 'x', formType: '10-K', reportDate: '2025-12-31', availableAt: '2026-02-01' }], '2026-02-01')).toHaveLength(1); });
});

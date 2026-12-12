import type { Fundamentals, HistoricalPrice } from '@market-beacon/shared';
import type { PointInTimeEarnings, PointInTimeFiling, PointInTimeFundamental } from './types.js';

export const onOrBefore = (value: string, boundary: string) => value <= boundary;

export function pricesAvailableOn(prices: HistoricalPrice[], evaluationDate: string): HistoricalPrice[] {
  return prices.filter(price => onOrBefore(price.date, evaluationDate)).sort((a, b) => a.date.localeCompare(b.date));
}

export function selectFundamental(fundamentals: PointInTimeFundamental[], evaluationDate: string): PointInTimeFundamental | null {
  return fundamentals.filter(item => onOrBefore(item.availableAt, evaluationDate)).sort((a, b) => b.availableAt.localeCompare(a.availableAt) || b.periodEnd.localeCompare(a.periodEnd))[0] ?? null;
}

export function earningsAvailableOn(earnings: PointInTimeEarnings[], evaluationDate: string): PointInTimeEarnings[] { return earnings.filter(item => onOrBefore(item.availableAt, evaluationDate)); }
export function filingsAvailableOn(filings: PointInTimeFiling[], evaluationDate: string): PointInTimeFiling[] { return filings.filter(item => onOrBefore(item.availableAt, evaluationDate)); }

export function stripUnsafeHistoricalValuation(item: PointInTimeFundamental | null): Fundamentals | null {
  if (!item) return null;
  if (item.source !== 'ALPHA_VANTAGE') return item.data;
  return { ...item.data, peRatio: null, forwardPe: null, pegRatio: null, priceToSales: null, priceToBook: null };
}

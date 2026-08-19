import { describe, expect, it } from 'vitest';
import type { Fundamentals, HistoricalPrice } from '@market-beacon/shared';
import { calculateOpportunity } from './engine.js';

const fundamentals: Fundamentals = { symbol: 'TEST', asOfDate: '2025-12-31', revenue: 100, revenueGrowth: 0.15, grossProfit: 60, grossMargin: 0.6, operatingIncome: 25, operatingMargin: 0.25, netIncome: 20, eps: 5, epsGrowth: 0.12, freeCashFlow: 18, cash: 30, totalDebt: 10, sharesOutstanding: 10, peRatio: 18, forwardPe: 16, pegRatio: 1.2, priceToSales: 3, priceToBook: 4, roe: 0.2, roic: 0.16, debtToEquity: 0.3, marketCap: 1000 };
const prices = (closes: number[]): HistoricalPrice[] => closes.map((close, i) => ({ date: `2026-01-${String(i + 1).padStart(2, '0')}`, open: close, high: i === 0 ? 120 : close + 1, low: close - 1, close, adjustedClose: null, volume: 1000 }));

describe('opportunity and downside rules', () => {
  it('identifies a quality pullback and explains it', () => { const result = calculateOpportunity(fundamentals, prices([119,116,112,108,104,101,99])); expect(result.classification).toBe('ATTRACTIVE_PULLBACK'); expect(result.scores.pullback).toBeGreaterThan(50); expect(result.reasons.some(x => x.includes('30-day high'))).toBe(true); });
  it('identifies elevated downside risk from deterministic fundamentals', () => { const result = calculateOpportunity({ ...fundamentals, peRatio: 90, revenueGrowth: -0.1, epsGrowth: -0.2, debtToEquity: 3 }, prices([100,105,110,115,120])); expect(result.riskClassification).toBe('HIGH_DOWNSIDE_RISK'); expect(result.classification).toBe('HIGH_RISK'); expect(result.risks.length).toBeGreaterThanOrEqual(3); });
  it('does not fabricate a score with insufficient data', () => { expect(calculateOpportunity(null, []).classification).toBe('INSUFFICIENT_DATA'); });
  it('keeps unavailable valuation nullable instead of treating it as cheap', () => {
    const result = calculateOpportunity({ ...fundamentals, peRatio: null, forwardPe: null, priceToSales: null }, prices([100, 99, 98, 97, 96, 95]));
    expect(result.scores.valuation).toBeNull();
    expect(result.confidence).toBeLessThan(1);
  });
});

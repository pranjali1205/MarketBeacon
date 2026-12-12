import { classifyMarketDate, getExpectedTradingSessions, type MarketCalendar } from './trading-calendar.js';

export type CoverageStatus = 'COMPLETE' | 'PARTIAL' | 'MISSING';
export type MissingSessionReason = 'DATA_NOT_AVAILABLE_FROM_PROVIDER' | 'DATA_NOT_REQUESTED' | 'DATA_NOT_RETURNED';
export type ProviderAccessState = 'NOT_REQUESTED' | 'SUCCEEDED' | 'RATE_LIMITED' | 'UNAVAILABLE';
export interface MissingSession { date: string; reason: MissingSessionReason }
export interface MarketNotOpen { date: string; reason: 'MARKET_NOT_OPEN'; type: 'WEEKEND' | 'MARKET_HOLIDAY' }
export interface CoverageSummary {
  status: CoverageStatus; market: MarketCalendar; startDate: string; endDate: string;
  expectedSessions: number; availableSessions: number; missingSessions: number; coveragePercent: number;
  missing: MissingSession[]; marketNotOpen: MarketNotOpen[]; providerAccess: ProviderAccessState;
}

export function calculatePriceCoverage(startDate: string, endDate: string, storedDates: Iterable<string>, reasons: ReadonlyMap<string, MissingSessionReason> = new Map(), market: MarketCalendar = 'US_EQUITIES', providerAccess: ProviderAccessState = 'NOT_REQUESTED'): CoverageSummary {
  const expected = getExpectedTradingSessions(startDate, endDate, market); const stored = new Set(storedDates);
  const missing = expected.filter(date => !stored.has(date)).map(date => ({ date, reason: reasons.get(date) ?? 'DATA_NOT_REQUESTED' as MissingSessionReason }));
  const marketNotOpen: MarketNotOpen[] = []; for (let cursor = new Date(`${startDate}T00:00:00.000Z`), end = new Date(`${endDate}T00:00:00.000Z`); cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 1)) { const date = cursor.toISOString().slice(0, 10); const item = classifyMarketDate(date, market); if (item.type === 'WEEKEND' || item.type === 'MARKET_HOLIDAY') marketNotOpen.push({ date, reason: 'MARKET_NOT_OPEN', type: item.type }); }
  const available = expected.length - missing.length; const status: CoverageStatus = available === 0 ? 'MISSING' : missing.length ? 'PARTIAL' : 'COMPLETE';
  return { status, market, startDate, endDate, expectedSessions: expected.length, availableSessions: available, missingSessions: missing.length, coveragePercent: expected.length ? Number(((available / expected.length) * 100).toFixed(2)) : 100, missing, marketNotOpen, providerAccess };
}

export function missingDateRanges(summary: CoverageSummary, includeProviderLimitations = false): Array<{ startDate: string; endDate: string }> {
  const expected = getExpectedTradingSessions(summary.startDate, summary.endDate, summary.market);
  const targets = new Set(summary.missing.filter(item => includeProviderLimitations || item.reason !== 'DATA_NOT_AVAILABLE_FROM_PROVIDER').map(item => item.date));
  const ranges: Array<{ startDate: string; endDate: string }> = []; let current: { startDate: string; endDate: string } | null = null;
  for (const date of expected) {
    if (!targets.has(date)) { if (current) ranges.push(current); current = null; continue; }
    if (!current) current = { startDate: date, endDate: date }; else current.endDate = date;
  }
  if (current) ranges.push(current); return ranges;
}

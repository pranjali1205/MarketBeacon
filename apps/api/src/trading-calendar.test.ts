import { describe, expect, it } from 'vitest';
import { classifyMarketDate, getExpectedTradingSessions } from './trading-calendar.js';

describe('US equities trading calendar', () => {
  it('excludes weekends and known full holidays', () => {
    expect(classifyMarketDate('2026-01-17').type).toBe('WEEKEND');
    expect(classifyMarketDate('2026-01-19')).toMatchObject({ type: 'MARKET_HOLIDAY', name: 'Martin Luther King Jr. Day' });
    expect(getExpectedTradingSessions('2026-01-17', '2026-01-20')).toEqual(['2026-01-20']);
  });
  it('treats early-close dates as expected sessions', () => {
    expect(classifyMarketDate('2026-11-27').type).toBe('EARLY_CLOSE');
    expect(getExpectedTradingSessions('2026-11-27', '2026-11-27')).toEqual(['2026-11-27']);
  });
  it('covers Good Friday and exceptional closures', () => {
    expect(classifyMarketDate('2026-04-03').type).toBe('MARKET_HOLIDAY');
    expect(classifyMarketDate('2018-12-05').type).toBe('MARKET_HOLIDAY');
  });
});

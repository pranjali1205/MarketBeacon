import { describe, expect, it, vi } from 'vitest';
import { AlphaVantageProvider } from './alpha-vantage.js';

describe('AlphaVantageProvider normalization', () => {
  it('normalizes daily prices and preserves missing adjusted close', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ 'Time Series (Daily)': { '2026-01-02': { '1. open': '10.1', '2. high': '11', '3. low': '9.8', '4. close': '10.7', '5. volume': '1234' } } })));
    const provider = new AlphaVantageProvider('secret', fetcher);
    await expect(provider.getDailyPrices('ABC')).resolves.toEqual([{ date: '2026-01-02', open: 10.1, high: 11, low: 9.8, close: 10.7, adjustedClose: null, volume: 1234 }]);
    expect(fetcher.mock.calls[0]![0]).toContain('function=TIME_SERIES_DAILY');
  });
  it('turns provider notices into a safe rate-limit error', async () => {
    const provider = new AlphaVantageProvider('secret', vi.fn().mockResolvedValue(new Response(JSON.stringify({ Note: 'limit' }))));
    await expect(provider.getDailyPrices('ABC')).rejects.toMatchObject({ code: 'RATE_LIMITED', provider: 'ALPHA_VANTAGE', retryable: true });
  });
  it('preserves provider null sentinels without changing genuine zeroes', async () => {
    const { alphaVantageInternals } = await import('./alpha-vantage.js');
    expect(alphaVantageInternals.numberOrNull('None')).toBeNull();
    expect(alphaVantageInternals.numberOrNull('null')).toBeNull();
    expect(alphaVantageInternals.numberOrNull('0')).toBe(0);
    expect(alphaVantageInternals.numberOrNull('-12.5')).toBe(-12.5);
  });
});

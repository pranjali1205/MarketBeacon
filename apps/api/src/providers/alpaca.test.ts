import { describe, expect, it, vi } from 'vitest';
import { ProviderError } from '../errors.js';
import { AlpacaProvider } from './alpaca.js';

const response = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const bar = (t = '2024-01-03T05:00:00Z') => ({ t, o: 100, h: 110, l: 90, c: 105, v: 1234, n: 99, vw: 102 });

describe('AlpacaProvider', () => {
  it('normalizes daily bars, symbols, timestamps, ETF symbols, and adjustment basis', async () => {
    const fetcher = vi.fn().mockResolvedValue(response({ bars: { SPY: [bar()] }, next_page_token: null }));
    const provider = new AlpacaProvider('key', 'secret', { fetcher });
    await expect(provider.getDailyPrices('spy', { startDate: '2024-01-01', endDate: '2024-01-04', adjustment: 'SPLIT' })).resolves.toEqual([
      { date: '2024-01-03', open: 100, high: 110, low: 90, close: 105, adjustedClose: 105, volume: 1234 }
    ]);
    const url = String(fetcher.mock.calls[0]![0]);
    expect(url).toContain('symbols=SPY'); expect(url).toContain('adjustment=split'); expect(url).toContain('feed=iex');
    expect(fetcher.mock.calls[0]![1].headers).toEqual({ 'APCA-API-KEY-ID': 'key', 'APCA-API-SECRET-KEY': 'secret' });
  });

  it('follows pagination and orders results', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(response({ bars: { AAPL: [bar('2024-01-04T05:00:00Z')] }, next_page_token: 'next' }))
      .mockResolvedValueOnce(response({ bars: { AAPL: [bar('2024-01-03T05:00:00Z')] }, next_page_token: null }));
    const values = await new AlpacaProvider('key', 'secret', { fetcher }).getDailyPrices('AAPL');
    expect(values.map(value => value.date)).toEqual(['2024-01-03', '2024-01-04']);
    expect(String(fetcher.mock.calls[1]![0])).toContain('page_token=next');
  });

  it.each([[429, 'RATE_LIMITED'], [401, 'AUTHENTICATION_ERROR'], [403, 'AUTHENTICATION_ERROR'], [422, 'INVALID_REQUEST'], [500, 'PROVIDER_ERROR']] as const)('normalizes HTTP %s', async (status, code) => {
    const fetcher = vi.fn().mockResolvedValue(response({ message: 'redacted' }, status, status === 429 ? { 'retry-after': '12' } : {}));
    await expect(new AlpacaProvider('key', 'secret', { fetcher }).getDailyPrices('AAPL')).rejects.toMatchObject({ code, provider: 'ALPACA', ...(status === 429 ? { retryAfterMs: 12000 } : {}) });
  });

  it('rejects malformed or invalid OHLCV without fabricating values', async () => {
    const fetcher = vi.fn().mockResolvedValue(response({ bars: { AAPL: [{ ...bar(), l: 120 }] }, next_page_token: null }));
    await expect(new AlpacaProvider('key', 'secret', { fetcher }).getDailyPrices('AAPL')).rejects.toBeInstanceOf(ProviderError);
  });

  it('normalizes dividends and splits', async () => {
    const fetcher = vi.fn().mockResolvedValue(response({ corporate_actions: {
      cash_dividends: [{ id: 'd1', symbol: 'SPY', ex_date: '2024-03-15', payable_date: '2024-04-30', rate: '1.50' }],
      forward_splits: [{ id: 's1', symbol: 'AAPL', process_date: '2020-08-31', old_rate: '1', new_rate: '4' }], reverse_splits: []
    }, next_page_token: null }));
    await expect(new AlpacaProvider('key', 'secret', { fetcher }).getCorporateActions(['AAPL', 'SPY'], { startDate: '2020-01-01', endDate: '2024-12-31' })).resolves.toEqual([
      expect.objectContaining({ id: 'd1', symbol: 'SPY', type: 'CASH_DIVIDEND', cashAmount: 1.5 }),
      expect.objectContaining({ id: 's1', symbol: 'AAPL', type: 'FORWARD_SPLIT', splitFrom: 1, splitTo: 4 })
    ]);
  });

  it('records rate-limit metadata without exposing credentials', async () => {
    const fetcher = vi.fn().mockResolvedValue(response({ bars: { QQQ: [bar()] }, next_page_token: null }, 200, { 'x-ratelimit-limit': '200', 'x-ratelimit-remaining': '199', 'x-ratelimit-reset': '123' }));
    const provider = new AlpacaProvider('key', 'secret', { fetcher }); await provider.getDailyPrices('QQQ');
    expect(provider.getRateLimitSnapshot()).toEqual({ limit: 200, remaining: 199, reset: '123', retryAfterSeconds: null });
  });
});

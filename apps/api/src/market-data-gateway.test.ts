import { describe, expect, it, vi } from 'vitest';
import { MarketDataGateway } from './market-data-gateway.js';
import { ProviderError } from './errors.js';

const price = (date: string, close = 10) => ({ date, open: close, high: close + 1, low: close - 1, close, adjustedClose: null, volume: 100 });

function fixture(initial: Array<{ date: string; fetchedAt: Date }> = []) {
  const company = { id: 'company-1', symbol: 'AAPL', name: 'Apple', assetType: 'STOCK', cik: null, secFactsFetchedAt: null };
  const rows: any[] = initial.map(item => ({ id: item.date, companyId: company.id, ...price(item.date), date: new Date(`${item.date}T00:00:00.000Z`), source: 'ALPHA_VANTAGE', fetchedAt: item.fetchedAt }));
  const db = {
    company: { findUnique: vi.fn().mockResolvedValue(company) },
    datasetCoverage: { findUnique: vi.fn().mockResolvedValue(null), upsert: vi.fn().mockResolvedValue({}) },
    priceHistory: {
      findMany: vi.fn(async ({ where }: any) => rows.filter(row => (!where.date?.gte || row.date >= where.date.gte) && (!where.date?.lte || row.date <= where.date.lte)).sort((a, b) => a.date.getTime() - b.date.getTime())),
      upsert: vi.fn(async ({ where, update, create }: any) => { const found = rows.find(row => row.companyId === where.companyId_date.companyId && row.date.getTime() === where.companyId_date.date.getTime()); if (found) Object.assign(found, update); else rows.push({ id: `row-${rows.length}`, ...create }); })
    }
  } as any;
  const market = {
    getDailyPrices: vi.fn().mockResolvedValue([price('2026-08-17'), price('2026-08-18')]),
    getCompanyProfile: vi.fn(), getEarnings: vi.fn(), getIncomeStatements: vi.fn(), getBalanceSheets: vi.fn(), getCashFlows: vi.fn(), getEtfProfile: vi.fn(), searchSymbols: vi.fn()
  } as any;
  const gateway = new MarketDataGateway(db, market, { getFilings: vi.fn(), getCompanyFacts: vi.fn() } as any);
  return { gateway, market, rows, db };
}

describe('MarketDataGateway price cache', () => {
  it('returns a fresh complete cache hit without provider work', async () => {
    const { gateway, market } = fixture([{ date: '2026-08-18', fetchedAt: new Date() }]);
    const result = await gateway.getPriceHistory('AAPL', { startDate: '2026-08-18', endDate: '2026-08-18' });
    expect(result.freshness.state).toBe('FRESH'); expect(result.freshness.complete).toBe(true); expect(market.getDailyPrices).not.toHaveBeenCalled();
  });

  it('returns stale cached data and revalidates without blocking', async () => {
    const { gateway, market } = fixture([{ date: '2026-08-17', fetchedAt: new Date(0) }]);
    const result = await gateway.getPriceHistory('AAPL');
    expect(result.freshness.state).toBe('STALE'); expect(result.data).toHaveLength(1);
    await vi.waitFor(() => expect(market.getDailyPrices).toHaveBeenCalledTimes(1));
  });

  it('falls back to stale data when refresh fails', async () => {
    const { gateway, market } = fixture([{ date: '2026-08-17', fetchedAt: new Date(0) }]);
    market.getDailyPrices.mockRejectedValue(new ProviderError('offline', 'NETWORK_ERROR', 'ALPHA_VANTAGE', true));
    const result = await gateway.getPriceHistory('AAPL', {}, { force: true, allowStale: true });
    expect(result.freshness.state).toBe('STALE'); expect(result.data).toHaveLength(1);
  });

  it('fetches and caches missing data', async () => {
    const { gateway, market, rows } = fixture();
    const result = await gateway.getPriceHistory('AAPL');
    expect(market.getDailyPrices).toHaveBeenCalledTimes(1); expect(rows).toHaveLength(2); expect(result.data).toHaveLength(2);
  });

  it('detects incomplete historical coverage and requests the missing range', async () => {
    const { gateway, market } = fixture([{ date: '2026-08-18', fetchedAt: new Date() }]);
    const result = await gateway.getPriceHistory('AAPL', { startDate: '2026-08-01', endDate: '2026-08-18' }, { allowStale: false });
    expect(market.getDailyPrices).toHaveBeenCalledWith('AAPL', { startDate: '2026-08-01', endDate: '2026-08-18' });
    expect(result.freshness.complete).toBe(false);
  });

  it('keeps freshness independent from partial coverage', async () => {
    const { gateway } = fixture([{ date: '2026-08-18', fetchedAt: new Date() }]);
    const result = await gateway.getPriceHistory('AAPL', { startDate: '2026-08-17', endDate: '2026-08-18' });
    expect(result.freshness.state).toBe('FRESH'); expect(result.coverage?.status).toBe('PARTIAL');
  });

  it('reports stale complete and stale partial independently', async () => {
    const complete = fixture([{ date: '2026-08-17', fetchedAt: new Date(0) }, { date: '2026-08-18', fetchedAt: new Date(0) }]);
    const completeResult = await complete.gateway.getPriceHistory('AAPL', { startDate: '2026-08-17', endDate: '2026-08-18' });
    expect(completeResult.freshness.state).toBe('STALE'); expect(completeResult.coverage?.status).toBe('COMPLETE');
    const partial = fixture([{ date: '2026-08-18', fetchedAt: new Date(0) }]);
    const partialResult = await partial.gateway.getPriceHistory('AAPL', { startDate: '2026-08-17', endDate: '2026-08-18' });
    expect(partialResult.freshness.state).toBe('STALE'); expect(partialResult.coverage?.status).toBe('PARTIAL');
  });

  it('persists compact-provider limitations and does not request them again', async () => {
    const { gateway, market, db } = fixture(); market.getDailyPriceCapabilities = vi.fn().mockReturnValue({ supportsDateRange: false, maxSessions: 100 });
    market.getDailyPrices.mockResolvedValue([price('2026-08-18')]);
    const first = await gateway.getPriceHistory('AAPL', { startDate: '2026-08-17', endDate: '2026-08-18' }, { allowStale: false });
    expect(first.coverage?.missing[0]).toEqual({ date: '2026-08-17', reason: 'DATA_NOT_AVAILABLE_FROM_PROVIDER' });
    db.datasetCoverage.findUnique.mockResolvedValue({ missingSessions: first.coverage!.missing });
    await gateway.getPriceHistory('AAPL', { startDate: '2026-08-17', endDate: '2026-08-18' });
    expect(market.getDailyPrices).toHaveBeenCalledTimes(1);
  });

  it('marks provider access unavailable when stale fallback follows an outage', async () => {
    const { gateway, market } = fixture([{ date: '2026-08-18', fetchedAt: new Date(0) }]);
    market.getDailyPrices.mockRejectedValue(new ProviderError('offline', 'NETWORK_ERROR', 'ALPHA_VANTAGE', true));
    const result = await gateway.getPriceHistory('AAPL', { startDate: '2026-08-17', endDate: '2026-08-18' }, { force: true, allowStale: true });
    expect(result.coverage?.providerAccess).toBe('UNAVAILABLE');
  });

  it('coalesces duplicate concurrent requests', async () => {
    const { gateway, market } = fixture();
    let release!: (value: ReturnType<typeof price>[]) => void;
    market.getDailyPrices.mockReturnValue(new Promise(resolve => { release = resolve; }));
    const first = gateway.getPriceHistory('AAPL'); const second = gateway.getPriceHistory('AAPL');
    await vi.waitFor(() => expect(market.getDailyPrices).toHaveBeenCalledTimes(1)); release([price('2026-08-18')]);
    await Promise.all([first, second]); expect(market.getDailyPrices).toHaveBeenCalledTimes(1);
  });

  it('propagates rate limits and suppresses another provider call during cooldown', async () => {
    const { gateway, market } = fixture();
    market.getDailyPrices.mockRejectedValue(new ProviderError('limited', 'RATE_LIMITED', 'ALPHA_VANTAGE', true, 60_000));
    await expect(gateway.getPriceHistory('AAPL')).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    await expect(gateway.getPriceHistory('AAPL')).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    expect(market.getDailyPrices).toHaveBeenCalledTimes(1);
  });
});

import type { Fundamentals, HistoricalPrice } from '@market-beacon/shared';
import type { PrismaClient } from '@prisma/client';
import { ProviderError, safeError } from './errors.js';
import type { MarketDataGateway } from './market-data-gateway.js';
import { calculateOpportunity } from './scoring/engine.js';

const numeric = (value: unknown): number | null => value == null ? null : Number(value);
export interface SyncOptions { force?: boolean }
export interface SymbolSyncResult { ok: boolean; symbol: string; cached?: boolean; prices?: number; earnings?: number; filings?: number; classification?: string; error?: ReturnType<typeof safeError> }

/** Manual orchestration and signal persistence. Provider/cache decisions live in MarketDataGateway. */
export class IngestionService {
  constructor(private readonly db: PrismaClient, private readonly gateway: MarketDataGateway) {}

  async syncSymbol(rawSymbol: string, options: SyncOptions = {}) {
    const { results } = await this.syncSymbols([rawSymbol], options);
    const result = results[0]!;
    if (!result.ok) throw new ProviderError(result.error!.message, result.error!.code, result.error!.provider === 'SEC_EDGAR' ? 'SEC_EDGAR' : 'ALPHA_VANTAGE', result.error!.retryable);
    return result;
  }

  async syncSymbols(rawSymbols: string[], options: SyncOptions = {}) {
    const symbols = [...new Set(rawSymbols.map(value => value.trim().toUpperCase()))];
    const run = await this.db.syncRun.create({ data: { status: 'RUNNING', symbolsAttempted: symbols.length } });
    const results: SymbolSyncResult[] = [];
    for (const symbol of symbols) results.push(await this.syncOne(run.id, symbol, options));
    const succeeded = results.filter(result => result.ok).length;
    await this.db.syncRun.update({ where: { id: run.id }, data: { completedAt: new Date(), symbolsSucceeded: succeeded, symbolsFailed: results.length - succeeded, status: succeeded === results.length ? 'SUCCESS' : succeeded ? 'PARTIAL' : 'FAILED' } });
    return { runId: run.id, results };
  }

  private async attempt<T>(runId: string, symbol: string, provider: string, companyId: string | null, work: () => Promise<T>) {
    const attempt = await this.db.syncAttempt.create({ data: { runId, symbol, provider, companyId, status: 'RUNNING' } });
    try { const value = await work(); await this.db.syncAttempt.update({ where: { id: attempt.id }, data: { status: 'SUCCESS', completedAt: new Date() } }); return value; }
    catch (error) { const safe = safeError(error); await this.db.syncAttempt.update({ where: { id: attempt.id }, data: { status: 'FAILED', completedAt: new Date(), errorCode: safe.code, errorMessage: safe.message, retryable: safe.retryable } }); throw error; }
  }

  private async syncOne(runId: string, symbol: string, options: SyncOptions): Promise<SymbolSyncResult> {
    const company = await this.db.company.findUnique({ where: { symbol } });
    try {
      const market = await this.attempt(runId, symbol, 'ALPHA_VANTAGE', company?.id ?? null, async () => {
        const price = await this.gateway.getPriceHistory(symbol, {}, { force: options.force, allowStale: false });
        const resolved = await this.db.company.findUniqueOrThrow({ where: { symbol } });
        const [fundamentals, earnings] = await Promise.all([
          this.gateway.getFundamentals(symbol, { force: options.force, allowStale: false }),
          this.gateway.getEarnings(symbol, { force: options.force, allowStale: false })
        ]);
        if (resolved.assetType === 'ETF') await this.gateway.getEtfProfile(symbol, { force: options.force });
        return { price, fundamentals, earnings, company: resolved };
      });
      let filings = { data: [] as unknown[], freshness: { state: 'MISSING' } as any };
      try { filings = await this.attempt(runId, symbol, 'SEC_EDGAR', market.company.id, () => this.gateway.getFilings(symbol, { force: options.force, allowStale: false })) as any; }
      catch (error) {
        const analysis = await this.calculateStoredSignal(market.company.id, symbol);
        return { ok: false, symbol, cached: market.price.freshness.state === 'FRESH', prices: market.price.data.length, earnings: market.earnings.data.length, filings: 0, classification: analysis.classification, error: safeError(error) };
      }
      const analysis = await this.calculateStoredSignal(market.company.id, symbol);
      return { ok: true, symbol, cached: market.price.freshness.state === 'FRESH', prices: market.price.data.length, earnings: market.earnings.data.length, filings: filings.data.length, classification: analysis.classification };
    } catch (error) { return { ok: false, symbol, error: safeError(error) }; }
  }

  async calculateStoredSignal(companyId: string, symbol: string) {
    const [rows, fundamental] = await Promise.all([
      this.db.priceHistory.findMany({ where: { companyId }, orderBy: { date: 'asc' }, take: 100 }),
      this.db.companyFundamentals.findFirst({ where: { companyId }, orderBy: { asOfDate: 'desc' } })
    ]);
    const prices: HistoricalPrice[] = rows.map(row => ({ date: row.date.toISOString().slice(0, 10), open: Number(row.open), high: Number(row.high), low: Number(row.low), close: Number(row.close), adjustedClose: numeric(row.adjustedClose), volume: Number(row.volume) }));
    const f: Fundamentals | null = fundamental ? { symbol, asOfDate: fundamental.asOfDate.toISOString().slice(0, 10), revenue: numeric(fundamental.revenue), revenueGrowth: fundamental.revenueGrowth, grossProfit: numeric(fundamental.grossProfit), grossMargin: fundamental.grossMargin, operatingIncome: numeric(fundamental.operatingIncome), operatingMargin: fundamental.operatingMargin, netIncome: numeric(fundamental.netIncome), eps: fundamental.eps, epsGrowth: fundamental.epsGrowth, freeCashFlow: numeric(fundamental.freeCashFlow), cash: numeric(fundamental.cash), totalDebt: numeric(fundamental.totalDebt), sharesOutstanding: numeric(fundamental.sharesOutstanding), peRatio: fundamental.peRatio, forwardPe: fundamental.forwardPe, pegRatio: fundamental.pegRatio, priceToSales: fundamental.priceToSales, priceToBook: fundamental.priceToBook, roe: fundamental.roe, roic: fundamental.roic, debtToEquity: fundamental.debtToEquity, marketCap: null } : null;
    const analysis = calculateOpportunity(f, prices);
    await this.db.opportunitySignal.create({ data: { companyId, priceChange: analysis.priceChange, valuationScore: analysis.scores.valuation, qualityScore: analysis.scores.quality, growthScore: analysis.scores.growth, financialHealthScore: analysis.scores.quality, pullbackScore: analysis.scores.pullback, riskScore: analysis.scores.risk, overallScore: analysis.scores.overall, confidence: analysis.confidence, classification: analysis.classification, riskClassification: analysis.riskClassification, reasons: analysis.reasons, risks: analysis.risks } });
    return analysis;
  }
}

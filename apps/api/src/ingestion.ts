import type { Fundamentals, HistoricalPrice, MarketDataProvider } from '@market-beacon/shared';
import { PrismaClient } from '@prisma/client';
import type { SecDataProvider } from './providers/sec.js';
import { ProviderError, safeError } from './errors.js';
import { calculateOpportunity } from './scoring/engine.js';

const SOURCE_ALPHA = 'ALPHA_VANTAGE';
const SOURCE_SEC = 'SEC_EDGAR';
const HOUR = 60 * 60 * 1000;
const date = (value: string) => new Date(`${value}T00:00:00.000Z`);
const growth = (current: number | null | undefined, previous: number | null | undefined) => current != null && previous != null && previous !== 0 ? (current - previous) / Math.abs(previous) : null;
const fresh = (value: Date | null | undefined, maxAgeMs: number) => Boolean(value && Date.now() - value.getTime() < maxAgeMs);
const number = (value: unknown): number | null => value === null || value === undefined ? null : Number(value);

export interface SyncOptions { force?: boolean }
export interface SymbolSyncResult { ok: boolean; symbol: string; cached?: boolean; prices?: number; earnings?: number; filings?: number; classification?: string; error?: ReturnType<typeof safeError> }

export class IngestionService {
  constructor(private readonly db: PrismaClient, private readonly market: MarketDataProvider, private readonly sec: SecDataProvider) {}

  async syncSymbol(rawSymbol: string, options: SyncOptions = {}) {
    const { results } = await this.syncSymbols([rawSymbol], options);
    const result = results[0]!;
    if (!result.ok) throw new ProviderError(result.error!.message, result.error!.code, result.error!.provider === SOURCE_SEC ? 'SEC_EDGAR' : 'ALPHA_VANTAGE', result.error!.retryable);
    return result;
  }

  async syncSymbols(rawSymbols: string[], options: SyncOptions = {}) {
    const symbols = [...new Set(rawSymbols.map(item => item.trim().toUpperCase()))];
    const run = await this.db.syncRun.create({ data: { status: 'RUNNING', symbolsAttempted: symbols.length } });
    const results: SymbolSyncResult[] = [];
    for (const symbol of symbols) results.push(await this.syncOne(run.id, symbol, options));
    const succeeded = results.filter(result => result.ok).length;
    await this.db.syncRun.update({ where: { id: run.id }, data: { completedAt: new Date(), symbolsSucceeded: succeeded, symbolsFailed: results.length - succeeded, status: succeeded === results.length ? 'SUCCESS' : succeeded ? 'PARTIAL' : 'FAILED' } });
    return { runId: run.id, results };
  }

  private async attempt<T>(runId: string, symbol: string, provider: string, companyId: string | null, work: () => Promise<T>): Promise<T> {
    const attempt = await this.db.syncAttempt.create({ data: { runId, symbol, provider, companyId, status: 'RUNNING' } });
    try {
      const value = await work();
      await this.db.syncAttempt.update({ where: { id: attempt.id }, data: { status: 'SUCCESS', completedAt: new Date() } });
      return value;
    } catch (error) {
      const safe = safeError(error);
      await this.db.syncAttempt.update({ where: { id: attempt.id }, data: { status: 'FAILED', completedAt: new Date(), errorCode: safe.code, errorMessage: safe.message, retryable: safe.retryable } });
      throw error;
    }
  }

  private async syncOne(runId: string, symbol: string, options: SyncOptions): Promise<SymbolSyncResult> {
    let company = await this.db.company.findUnique({ where: { symbol }, include: { prices: { take: 1, orderBy: { date: 'desc' } }, fundamentals: { take: 1, orderBy: { asOfDate: 'desc' } } } });
    try {
      const alphaFresh = !options.force && company && fresh(company.profileFetchedAt, 7 * 24 * HOUR) && fresh(company.prices[0]?.fetchedAt, 12 * HOUR) && (company.assetType === 'ETF' || fresh(company.fundamentals[0]?.fetchedAt, 7 * 24 * HOUR));
      let alphaCounts = { prices: 0, earnings: 0 };
      if (!alphaFresh) {
        alphaCounts = await this.attempt(runId, symbol, SOURCE_ALPHA, company?.id ?? null, async () => {
          const fetchedAt = new Date();
          if (company?.assetType === 'ETF') {
            const prices = await this.market.getDailyPrices(symbol);
            await Promise.all(prices.map(p => this.db.priceHistory.upsert({ where: { companyId_date: { companyId: company!.id, date: date(p.date) } }, update: { open: p.open, high: p.high, low: p.low, close: p.close, adjustedClose: p.adjustedClose, volume: BigInt(p.volume), source: SOURCE_ALPHA, fetchedAt }, create: { companyId: company!.id, date: date(p.date), open: p.open, high: p.high, low: p.low, close: p.close, adjustedClose: p.adjustedClose, volume: BigInt(p.volume), source: SOURCE_ALPHA, fetchedAt } })));
            const etf = await this.market.getEtfProfile(symbol);
            company = await this.db.company.update({ where: { id: company.id }, data: { name: etf?.symbol ?? company.name, profileSource: SOURCE_ALPHA, profileFetchedAt: fetchedAt }, include: { prices: { take: 1, orderBy: { date: 'desc' } }, fundamentals: { take: 1, orderBy: { asOfDate: 'desc' } } } });
            return { prices: prices.length, earnings: 0 };
          }
          const profile = await this.market.getCompanyProfile(symbol);
          company = await this.db.company.upsert({ where: { symbol }, update: { name: profile.name, exchange: profile.exchange, assetType: profile.assetType, cik: profile.cik, sector: profile.sector, industry: profile.industry, country: profile.country, description: profile.description, marketCap: profile.marketCap, profileSource: SOURCE_ALPHA, profileFetchedAt: fetchedAt }, create: { symbol, name: profile.name, exchange: profile.exchange, assetType: profile.assetType, cik: profile.cik, sector: profile.sector, industry: profile.industry, country: profile.country, description: profile.description, marketCap: profile.marketCap, profileSource: SOURCE_ALPHA, profileFetchedAt: fetchedAt }, include: { prices: { take: 1, orderBy: { date: 'desc' } }, fundamentals: { take: 1, orderBy: { asOfDate: 'desc' } } } });
          const prices = await this.market.getDailyPrices(symbol);
          await Promise.all(prices.map(p => this.db.priceHistory.upsert({ where: { companyId_date: { companyId: company!.id, date: date(p.date) } }, update: { open: p.open, high: p.high, low: p.low, close: p.close, adjustedClose: p.adjustedClose, volume: BigInt(p.volume), source: SOURCE_ALPHA, fetchedAt }, create: { companyId: company!.id, date: date(p.date), open: p.open, high: p.high, low: p.low, close: p.close, adjustedClose: p.adjustedClose, volume: BigInt(p.volume), source: SOURCE_ALPHA, fetchedAt } })));
          const earnings = await this.market.getEarnings(symbol);
          await Promise.all(earnings.map(e => this.db.earningsEvent.upsert({ where: { companyId_fiscalDate: { companyId: company!.id, fiscalDate: date(e.fiscalDate) } }, update: { reportedDate: e.reportedDate ? date(e.reportedDate) : null, estimatedEps: e.estimatedEps, reportedEps: e.reportedEps, estimatedRevenue: e.estimatedRevenue, reportedRevenue: e.reportedRevenue, surprise: e.surprise, source: SOURCE_ALPHA, fetchedAt }, create: { companyId: company!.id, fiscalDate: date(e.fiscalDate), reportedDate: e.reportedDate ? date(e.reportedDate) : null, estimatedEps: e.estimatedEps, reportedEps: e.reportedEps, estimatedRevenue: e.estimatedRevenue, reportedRevenue: e.reportedRevenue, surprise: e.surprise, source: SOURCE_ALPHA, fetchedAt } })));
          const income = await this.market.getIncomeStatements(symbol); const balance = await this.market.getBalanceSheets(symbol); const cashFlows = await this.market.getCashFlows(symbol);
          const latestIncome = income[0]; const priorIncome = income[1]; const latestBalance = balance[0]; const latestCash = cashFlows[0];
          if (latestIncome) {
            const f = this.normalizeFundamentals(symbol, profile, latestIncome, priorIncome, latestBalance, latestCash, earnings);
            await this.db.companyFundamentals.upsert({ where: { companyId_asOfDate: { companyId: company!.id, asOfDate: date(f.asOfDate) } }, update: { ...this.fundamentalRecord(f), source: SOURCE_ALPHA, fetchedAt, periodType: 'ANNUAL', currency: latestIncome.currency ?? null }, create: { companyId: company!.id, asOfDate: date(f.asOfDate), ...this.fundamentalRecord(f), source: SOURCE_ALPHA, fetchedAt, periodType: 'ANNUAL', currency: latestIncome.currency ?? null } });
          }
          return { prices: prices.length, earnings: earnings.length };
        });
      }
      if (!company) throw new ProviderError('Company identity could not be resolved.', 'INSUFFICIENT_DATA');
      let filingsCount = 0;
      if (company.cik && (options.force || !fresh(company.secFactsFetchedAt, 24 * HOUR))) {
        filingsCount = await this.attempt(runId, symbol, SOURCE_SEC, company.id, async () => {
          const fetchedAt = new Date();
          const [filings] = await Promise.all([this.sec.getFilings(company!.cik!), this.sec.getCompanyFacts(company!.cik!)]);
          await Promise.all(filings.map(item => this.db.filing.upsert({ where: { companyId_accessionNumber: { companyId: company!.id, accessionNumber: item.accessionNumber } }, update: { formType: item.formType, filingDate: date(item.filingDate), reportDate: item.reportDate ? date(item.reportDate) : null, primaryDocument: item.primaryDocument, filingUrl: item.filingUrl, source: SOURCE_SEC, fetchedAt }, create: { companyId: company!.id, accessionNumber: item.accessionNumber, formType: item.formType, filingDate: date(item.filingDate), reportDate: item.reportDate ? date(item.reportDate) : null, primaryDocument: item.primaryDocument, filingUrl: item.filingUrl, source: SOURCE_SEC, fetchedAt } })));
          await this.db.company.update({ where: { id: company!.id }, data: { secFactsFetchedAt: fetchedAt } });
          return filings.length;
        });
      }
      const analysis = await this.calculateStoredSignal(company.id, symbol);
      return { ok: true, symbol, cached: Boolean(alphaFresh), ...alphaCounts, filings: filingsCount, classification: analysis.classification };
    } catch (error) { return { ok: false, symbol, error: safeError(error) }; }
  }

  private async calculateStoredSignal(companyId: string, symbol: string) {
    const [rows, fundamental] = await Promise.all([this.db.priceHistory.findMany({ where: { companyId }, orderBy: { date: 'asc' }, take: 100 }), this.db.companyFundamentals.findFirst({ where: { companyId }, orderBy: { asOfDate: 'desc' } })]);
    const prices: HistoricalPrice[] = rows.map(row => ({ date: row.date.toISOString().slice(0, 10), open: Number(row.open), high: Number(row.high), low: Number(row.low), close: Number(row.close), adjustedClose: number(row.adjustedClose), volume: Number(row.volume) }));
    const f: Fundamentals | null = fundamental ? { symbol, asOfDate: fundamental.asOfDate.toISOString().slice(0, 10), revenue: number(fundamental.revenue), revenueGrowth: fundamental.revenueGrowth, grossProfit: number(fundamental.grossProfit), grossMargin: fundamental.grossMargin, operatingIncome: number(fundamental.operatingIncome), operatingMargin: fundamental.operatingMargin, netIncome: number(fundamental.netIncome), eps: fundamental.eps, epsGrowth: fundamental.epsGrowth, freeCashFlow: number(fundamental.freeCashFlow), cash: number(fundamental.cash), totalDebt: number(fundamental.totalDebt), sharesOutstanding: number(fundamental.sharesOutstanding), peRatio: fundamental.peRatio, forwardPe: fundamental.forwardPe, pegRatio: fundamental.pegRatio, priceToSales: fundamental.priceToSales, priceToBook: fundamental.priceToBook, roe: fundamental.roe, roic: fundamental.roic, debtToEquity: fundamental.debtToEquity, marketCap: null } : null;
    const analysis = calculateOpportunity(f, prices);
    await this.db.opportunitySignal.create({ data: { companyId, priceChange: analysis.priceChange, valuationScore: analysis.scores.valuation, qualityScore: analysis.scores.quality, growthScore: analysis.scores.growth, financialHealthScore: analysis.scores.quality, pullbackScore: analysis.scores.pullback, riskScore: analysis.scores.risk, overallScore: analysis.scores.overall, confidence: analysis.confidence, classification: analysis.classification, riskClassification: analysis.riskClassification, reasons: analysis.reasons, risks: analysis.risks } });
    return analysis;
  }

  private normalizeFundamentals(symbol: string, profile: any, latestIncome: any, priorIncome: any, latestBalance: any, latestCash: any, earnings: any[]): Fundamentals {
    return { symbol, asOfDate: latestIncome.fiscalDate, revenue: latestIncome.revenue ?? null, revenueGrowth: growth(latestIncome.revenue, priorIncome?.revenue), grossProfit: latestIncome.grossProfit ?? null, grossMargin: latestIncome.grossProfit != null && latestIncome.revenue ? latestIncome.grossProfit / latestIncome.revenue : null, operatingIncome: latestIncome.operatingIncome ?? null, operatingMargin: latestIncome.operatingIncome != null && latestIncome.revenue ? latestIncome.operatingIncome / latestIncome.revenue : null, netIncome: latestIncome.netIncome ?? null, eps: earnings[0]?.reportedEps ?? null, epsGrowth: earnings[0]?.reportedEps != null && earnings[4]?.reportedEps != null ? growth(earnings[0].reportedEps, earnings[4].reportedEps) : null, freeCashFlow: latestCash?.operatingCashFlow != null ? latestCash.operatingCashFlow - Math.abs(latestCash.capitalExpenditure ?? 0) : null, cash: latestBalance?.cash ?? null, totalDebt: latestBalance?.totalDebt ?? null, sharesOutstanding: profile.sharesOutstanding ?? null, peRatio: profile.peRatio ?? null, forwardPe: profile.forwardPe ?? null, pegRatio: profile.pegRatio ?? null, priceToSales: profile.priceToSales ?? null, priceToBook: profile.priceToBook ?? null, roe: profile.roe ?? null, roic: null, debtToEquity: null, marketCap: profile.marketCap };
  }
  private fundamentalRecord(f: Fundamentals) { const { symbol: _symbol, asOfDate: _date, marketCap: _cap, ...record } = f; return record; }
}

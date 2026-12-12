import type { CompanyProfile, EarningsData, EtfProfile, FinancialStatement, Fundamentals, HistoricalPrice, MarketDataProvider } from '@market-beacon/shared';
import { Prisma, type PrismaClient } from '@prisma/client';
import { DATA_FRESHNESS, freshnessState, type DataFreshness } from './data-freshness.js';
import { ProviderError } from './errors.js';
import type { SecDataProvider } from './providers/sec.js';
import { calculatePriceCoverage, missingDateRanges, type CoverageSummary, type MissingSessionReason, type ProviderAccessState } from './dataset-coverage.js';

const SOURCE_SEC = 'SEC_EDGAR';
const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const isoDay = (value: Date) => value.toISOString().slice(0, 10);
const numeric = (value: unknown): number | null => value == null ? null : Number(value);
const growth = (current: number | null | undefined, previous: number | null | undefined) => current != null && previous != null && previous !== 0 ? (current - previous) / Math.abs(previous) : null;

export interface GatewayResult<T> { data: T; freshness: DataFreshness; coverage?: CoverageSummary }
export interface GatewayOptions { force?: boolean; allowStale?: boolean }
export interface PriceRange { startDate?: string; endDate?: string }

export class MarketDataGateway {
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly limitedUntil = new Map<string, number>();
  private readonly etfProfiles = new Map<string, { value: EtfProfile | null; fetchedAt: Date }>();

  constructor(private readonly db: PrismaClient, private readonly market: MarketDataProvider, private readonly sec: SecDataProvider) {}
  private get marketSource() { return this.market.providerId ?? 'ALPHA_VANTAGE'; }

  private dedupe<T>(key: string, work: () => Promise<T>): Promise<T> {
    const existing = this.inFlight.get(key) as Promise<T> | undefined;
    if (existing) return existing;
    const promise = work().catch(error => {
      if (error instanceof ProviderError && error.code === 'RATE_LIMITED') this.limitedUntil.set(error.provider, Date.now() + (error.retryAfterMs ?? DATA_FRESHNESS.providerRateLimitCooldown));
      throw error;
    }).finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, promise);
    return promise;
  }

  private assertProviderAvailable(provider: string) {
    const until = this.limitedUntil.get(provider) ?? 0;
    if (until > Date.now()) throw new ProviderError('Provider quota is temporarily unavailable. Try again after the cooldown period.', 'RATE_LIMITED', provider as 'ALPHA_VANTAGE' | 'SEC_EDGAR' | 'ALPACA', true, until - Date.now());
    if (until) this.limitedUntil.delete(provider);
  }

  private meta(state: DataFreshness['state'], source: string | null, fetchedAt: Date | null, marketDate?: Date | null, complete?: boolean): DataFreshness {
    return { state, stale: state === 'STALE', source, retrievedAt: fetchedAt?.toISOString() ?? null, marketDate: marketDate ? isoDay(marketDate) : null, complete };
  }

  private async company(symbol: string) { return this.db.company.findUnique({ where: { symbol: symbol.toUpperCase() } }); }

  private async ensureCompany(symbol: string) {
    const normalized = symbol.toUpperCase();
    const cached = await this.company(normalized);
    if (cached) return cached;
    this.assertProviderAvailable(this.marketSource);
    const profile = await this.dedupe(`profile:${normalized}`, () => this.market.getCompanyProfile(normalized));
    const fetchedAt = new Date();
    return this.db.company.upsert({ where: { symbol: normalized }, update: this.profileRecord(profile, fetchedAt), create: { symbol: normalized, ...this.profileRecord(profile, fetchedAt) } });
  }

  async getLatestPrice(symbol: string, options: GatewayOptions = {}): Promise<GatewayResult<HistoricalPrice | null>> {
    const history = await this.getPriceHistory(symbol, {}, { allowStale: options.allowStale ?? true, force: options.force });
    return { data: history.data.at(-1) ?? null, freshness: history.freshness };
  }

  async getPriceHistory(symbol: string, range: PriceRange = {}, options: GatewayOptions = {}): Promise<GatewayResult<HistoricalPrice[]>> {
    const company = await this.ensureCompany(symbol);
    const where = { companyId: company.id, ...(range.startDate || range.endDate ? { date: { ...(range.startDate ? { gte: day(range.startDate) } : {}), ...(range.endDate ? { lte: day(range.endDate) } : {}) } } : {}) };
    const read = () => this.db.priceHistory.findMany({ where, orderBy: { date: 'asc' } });
    let rows = await read();
    const newestFetch = rows.reduce<Date | null>((latest, row) => !latest || row.fetchedAt > latest ? row.fetchedAt : latest, null);
    const state = options.force ? 'STALE' : freshnessState(newestFetch, range.startDate || range.endDate ? DATA_FRESHNESS.dailyPrices : DATA_FRESHNESS.latestPrice);
    let normalizedRange = this.coverageRange(rows, range);
    const savedReasons = normalizedRange ? await this.coverageReasons(company.id, normalizedRange) : new Map<string, MissingSessionReason>();
    let coverage = normalizedRange ? calculatePriceCoverage(normalizedRange.startDate, normalizedRange.endDate, rows.map(row => isoDay(row.date)), savedReasons) : undefined;
    const noActionableMissing = coverage?.status === 'PARTIAL' && missingDateRanges(coverage).length === 0;
    if (!options.force && state === 'FRESH' && (!coverage || coverage.status === 'COMPLETE' || noActionableMissing)) return { data: this.priceRows(rows), freshness: this.meta('FRESH', rows.at(-1)?.source ?? null, newestFetch, rows.at(-1)?.date ?? null, coverage?.status === 'COMPLETE'), coverage };

    const refresh = () => this.dedupe(`prices:${company.symbol}:${normalizedRange?.startDate ?? 'latest'}:${normalizedRange?.endDate ?? 'latest'}`, async () => {
      this.assertProviderAvailable(this.marketSource);
      if (coverage?.status === 'PARTIAL' && missingDateRanges(coverage).length === 0) return [];
      const capabilities = this.market.getDailyPriceCapabilities?.() ?? { supportsDateRange: false, maxSessions: null };
      const requests = coverage && capabilities.supportsDateRange ? missingDateRanges(coverage) : [normalizedRange ?? range];
      const fetched = (await Promise.all(requests.map(requestRange => this.market.getDailyPrices(company.symbol, requestRange)))).flat();
      const fetchedAt = new Date();
      await Promise.all(fetched.map(price => this.db.priceHistory.upsert({ where: { companyId_date: { companyId: company.id, date: day(price.date) } }, update: { ...this.priceRecord(price), source: this.marketSource, fetchedAt }, create: { companyId: company.id, date: day(price.date), ...this.priceRecord(price), source: this.marketSource, fetchedAt } })));
      if (normalizedRange) {
        const refreshedRows = await read(); const returnedDates = new Set(fetched.map(item => item.date)); const earliest = fetched[0]?.date;
        const reasons = new Map<string, MissingSessionReason>(savedReasons);
        const provisional = calculatePriceCoverage(normalizedRange.startDate, normalizedRange.endDate, refreshedRows.map(row => isoDay(row.date)), reasons, 'US_EQUITIES', 'SUCCEEDED');
        for (const item of provisional.missing) {
          if (!capabilities.supportsDateRange && capabilities.maxSessions && earliest && item.date < earliest) reasons.set(item.date, 'DATA_NOT_AVAILABLE_FROM_PROVIDER');
          else if (!returnedDates.has(item.date)) reasons.set(item.date, 'DATA_NOT_RETURNED');
        }
        coverage = calculatePriceCoverage(normalizedRange.startDate, normalizedRange.endDate, refreshedRows.map(row => isoDay(row.date)), reasons, 'US_EQUITIES', 'SUCCEEDED');
        await this.persistCoverage(company.id, coverage, fetchedAt);
      }
      return fetched;
    });

    if (rows.length && options.allowStale !== false && !options.force) {
      void refresh().catch(() => undefined);
      return { data: this.priceRows(rows), freshness: this.meta(state === 'FRESH' ? 'FRESH' : 'STALE', rows.at(-1)?.source ?? null, newestFetch, rows.at(-1)?.date ?? null, coverage?.status === 'COMPLETE'), coverage };
    }
    try { await refresh(); rows = await read(); }
    catch (error) {
      if (coverage && normalizedRange) {
        const providerAccess: ProviderAccessState = error instanceof ProviderError && error.code === 'RATE_LIMITED' ? 'RATE_LIMITED' : 'UNAVAILABLE';
        coverage = { ...coverage, providerAccess }; await this.persistCoverage(company.id, coverage, null);
      }
      if (rows.length && options.allowStale !== false) return { data: this.priceRows(rows), freshness: this.meta('STALE', rows.at(-1)?.source ?? null, newestFetch, rows.at(-1)?.date ?? null, coverage?.status === 'COMPLETE'), coverage };
      throw error;
    }
    const fetchedAt = rows.at(-1)?.fetchedAt ?? null;
    normalizedRange ??= this.coverageRange(rows, range);
    if (normalizedRange && !coverage) { coverage = calculatePriceCoverage(normalizedRange.startDate, normalizedRange.endDate, rows.map(row => isoDay(row.date)), new Map(), 'US_EQUITIES', 'SUCCEEDED'); await this.persistCoverage(company.id, coverage, fetchedAt); }
    return { data: this.priceRows(rows), freshness: this.meta('FRESH', rows.at(-1)?.source ?? null, fetchedAt, rows.at(-1)?.date ?? null, coverage?.status === 'COMPLETE'), coverage };
  }

  async getFundamentals(symbol: string, options: GatewayOptions = {}): Promise<GatewayResult<Fundamentals | null>> {
    const company = await this.ensureCompany(symbol);
    const read = () => this.db.companyFundamentals.findFirst({ where: { companyId: company.id }, orderBy: { asOfDate: 'desc' } });
    let row = await read();
    const state = options.force ? 'STALE' : freshnessState(row?.fetchedAt, DATA_FRESHNESS.fundamentals);
    if (!options.force && state === 'FRESH') return { data: row ? this.fundamentalRow(company.symbol, row) : null, freshness: this.meta('FRESH', row?.source ?? null, row?.fetchedAt ?? null) };
    if (company.assetType === 'ETF') return { data: null, freshness: this.meta(row ? state : 'MISSING', row?.source ?? null, row?.fetchedAt ?? null) };
    const refresh = () => this.dedupe(`fundamentals:${company.symbol}`, () => this.refreshFundamentals(company));
    if (row && options.allowStale !== false && !options.force) {
      void refresh().catch(() => undefined);
      return { data: this.fundamentalRow(company.symbol, row), freshness: this.meta('STALE', row.source, row.fetchedAt) };
    }
    try { await refresh(); row = await read(); }
    catch (error) { if (row && options.allowStale !== false) return { data: this.fundamentalRow(company.symbol, row), freshness: this.meta('STALE', row.source, row.fetchedAt) }; throw error; }
    return { data: row ? this.fundamentalRow(company.symbol, row) : null, freshness: this.meta(row ? 'FRESH' : 'MISSING', row?.source ?? null, row?.fetchedAt ?? null) };
  }

  async getEarnings(symbol: string, options: GatewayOptions = {}): Promise<GatewayResult<EarningsData[]>> {
    const company = await this.ensureCompany(symbol);
    const read = () => this.db.earningsEvent.findMany({ where: { companyId: company.id }, orderBy: { fiscalDate: 'desc' }, take: 20 });
    let rows = await read();
    const fetchedAt = rows[0]?.fetchedAt ?? null;
    const state = options.force ? 'STALE' : freshnessState(fetchedAt, DATA_FRESHNESS.earnings);
    if (!options.force && state === 'FRESH') return { data: this.earningsRows(rows), freshness: this.meta('FRESH', rows[0]?.source ?? null, fetchedAt) };
    if (company.assetType === 'ETF') return { data: [], freshness: this.meta('MISSING', null, null) };
    const refresh = () => this.dedupe(`earnings:${company.symbol}`, async () => {
      this.assertProviderAvailable(this.marketSource);
      const values = await this.fetchEarnings(company.symbol);
      const now = new Date();
      await Promise.all(values.map(value => this.db.earningsEvent.upsert({ where: { companyId_fiscalDate: { companyId: company.id, fiscalDate: day(value.fiscalDate) } }, update: { ...this.earningsRecord(value), source: this.marketSource, fetchedAt: now }, create: { companyId: company.id, fiscalDate: day(value.fiscalDate), ...this.earningsRecord(value), source: this.marketSource, fetchedAt: now } })));
    });
    if (rows.length && options.allowStale !== false && !options.force) { void refresh().catch(() => undefined); return { data: this.earningsRows(rows), freshness: this.meta('STALE', rows[0]?.source ?? null, fetchedAt) }; }
    try { await refresh(); rows = await read(); }
    catch (error) { if (rows.length && options.allowStale !== false) return { data: this.earningsRows(rows), freshness: this.meta('STALE', rows[0]?.source ?? null, fetchedAt) }; throw error; }
    return { data: this.earningsRows(rows), freshness: this.meta(rows.length ? 'FRESH' : 'MISSING', rows[0]?.source ?? null, rows[0]?.fetchedAt ?? null) };
  }

  async getEtfProfile(symbol: string, options: GatewayOptions = {}): Promise<GatewayResult<EtfProfile | null>> {
    const company = await this.ensureCompany(symbol);
    if (company.assetType !== 'ETF') return { data: null, freshness: this.meta('MISSING', null, null) };
    const cached = this.etfProfiles.get(company.symbol);
    const state = options.force ? 'STALE' : freshnessState(cached?.fetchedAt, DATA_FRESHNESS.etfProfile);
    if (cached && state === 'FRESH') return { data: cached.value, freshness: this.meta('FRESH', this.marketSource, cached.fetchedAt) };
    this.assertProviderAvailable(this.marketSource);
    const value = await this.dedupe(`etf:${company.symbol}`, () => this.market.getEtfProfile(company.symbol));
    const fetchedAt = new Date(); this.etfProfiles.set(company.symbol, { value, fetchedAt });
    return { data: value, freshness: this.meta(value ? 'FRESH' : 'MISSING', this.marketSource, fetchedAt) };
  }

  async getFilings(symbol: string, options: GatewayOptions = {}): Promise<GatewayResult<Awaited<ReturnType<SecDataProvider['getFilings']>>>> {
    const company = await this.ensureCompany(symbol);
    const read = () => this.db.filing.findMany({ where: { companyId: company.id }, orderBy: { filingDate: 'desc' }, take: 40 });
    let rows = await read();
    if (!company.cik || company.assetType === 'ETF') return { data: this.filingRows(rows), freshness: this.meta(rows.length ? freshnessState(rows[0]?.fetchedAt, DATA_FRESHNESS.filings) : 'MISSING', rows[0]?.source ?? null, rows[0]?.fetchedAt ?? null) };
    const state = options.force ? 'STALE' : freshnessState(company.secFactsFetchedAt, DATA_FRESHNESS.filings);
    if (!options.force && state === 'FRESH') return { data: this.filingRows(rows), freshness: this.meta('FRESH', SOURCE_SEC, company.secFactsFetchedAt) };
    const refresh = () => this.dedupe(`sec:${company.symbol}`, () => this.refreshSec(company));
    if (rows.length && options.allowStale !== false && !options.force) { void refresh().catch(() => undefined); return { data: this.filingRows(rows), freshness: this.meta('STALE', SOURCE_SEC, company.secFactsFetchedAt) }; }
    try { await refresh(); rows = await read(); }
    catch (error) { if (rows.length && options.allowStale !== false) return { data: this.filingRows(rows), freshness: this.meta('STALE', SOURCE_SEC, company.secFactsFetchedAt) }; throw error; }
    return { data: this.filingRows(rows), freshness: this.meta(rows.length ? 'FRESH' : 'MISSING', SOURCE_SEC, new Date()) };
  }

  private coverageRange(rows: Array<{ date: Date }>, range: PriceRange): { startDate: string; endDate: string } | null {
    if (!range.startDate && !range.endDate) return rows.length ? { startDate: isoDay(rows[0]!.date), endDate: isoDay(rows.at(-1)!.date) } : null;
    const startDate = range.startDate ?? (rows[0] ? isoDay(rows[0].date) : range.endDate!);
    const endDate = range.endDate ?? isoDay(new Date());
    return { startDate, endDate };
  }

  private async coverageReasons(companyId: string, range: { startDate: string; endDate: string }) {
    const row = await this.db.datasetCoverage.findUnique({ where: { companyId_datasetType_source_requestedStart_requestedEnd: { companyId, datasetType: 'DAILY_PRICES', source: this.marketSource, requestedStart: day(range.startDate), requestedEnd: day(range.endDate) } } });
    const values = Array.isArray(row?.missingSessions) ? row.missingSessions as Array<{ date: string; reason: MissingSessionReason }> : [];
    return new Map(values.map(item => [item.date, item.reason]));
  }

  private persistCoverage(companyId: string, coverage: CoverageSummary, providerFetchedAt: Date | null) {
    const record = { market: coverage.market, status: coverage.status, expectedSessions: coverage.expectedSessions, availableSessions: coverage.availableSessions, missingSessions: coverage.missing as unknown as Prisma.InputJsonValue, marketNotOpen: coverage.marketNotOpen as unknown as Prisma.InputJsonValue, providerAccess: coverage.providerAccess, coveragePercent: coverage.coveragePercent, checkedAt: new Date(), providerFetchedAt };
    return this.db.datasetCoverage.upsert({ where: { companyId_datasetType_source_requestedStart_requestedEnd: { companyId, datasetType: 'DAILY_PRICES', source: this.marketSource, requestedStart: day(coverage.startDate), requestedEnd: day(coverage.endDate) } }, update: record, create: { companyId, datasetType: 'DAILY_PRICES', source: this.marketSource, requestedStart: day(coverage.startDate), requestedEnd: day(coverage.endDate), ...record } });
  }

  private async refreshFundamentals(company: Awaited<ReturnType<MarketDataGateway['ensureCompany']>>) {
    this.assertProviderAvailable(this.marketSource);
    const [profile, income, balance, cash, earnings] = await Promise.all([
      this.market.getCompanyProfile(company.symbol), this.market.getIncomeStatements(company.symbol), this.market.getBalanceSheets(company.symbol), this.market.getCashFlows(company.symbol), this.fetchEarnings(company.symbol)
    ]);
    const current = income[0]; if (!current) return;
    const f = this.normalizeFundamentals(company.symbol, profile, current, income[1], balance[0], cash[0], earnings);
    const fetchedAt = new Date();
    await this.db.company.update({ where: { id: company.id }, data: this.profileRecord(profile, fetchedAt) });
    await this.db.companyFundamentals.upsert({ where: { companyId_asOfDate: { companyId: company.id, asOfDate: day(f.asOfDate) } }, update: { ...this.fundamentalRecord(f), source: this.marketSource, fetchedAt, periodType: 'ANNUAL', currency: current.currency ?? null }, create: { companyId: company.id, asOfDate: day(f.asOfDate), ...this.fundamentalRecord(f), source: this.marketSource, fetchedAt, periodType: 'ANNUAL', currency: current.currency ?? null } });
  }

  private fetchEarnings(symbol: string) { return this.dedupe(`provider:earnings:${symbol}`, () => this.market.getEarnings(symbol)); }

  private async refreshSec(company: Awaited<ReturnType<MarketDataGateway['ensureCompany']>>) {
    this.assertProviderAvailable(SOURCE_SEC);
    const [filings, facts] = await Promise.all([this.sec.getFilings(company.cik!), this.sec.getCompanyFacts(company.cik!)]);
    const fetchedAt = new Date();
    await Promise.all(filings.map(item => this.db.filing.upsert({ where: { companyId_accessionNumber: { companyId: company.id, accessionNumber: item.accessionNumber } }, update: { ...this.filingRecord(item), source: SOURCE_SEC, fetchedAt }, create: { companyId: company.id, accessionNumber: item.accessionNumber, ...this.filingRecord(item), source: SOURCE_SEC, fetchedAt } })));
    const normalized = this.normalizeSecFacts(company.symbol, facts);
    if (normalized) {
      const asOfDate = day(normalized.fundamentals.asOfDate);
      const existing = await this.db.companyFundamentals.findUnique({ where: { companyId_asOfDate: { companyId: company.id, asOfDate } } });
      if (!existing) await this.db.companyFundamentals.create({ data: { companyId: company.id, asOfDate, ...this.fundamentalRecord(normalized.fundamentals), source: SOURCE_SEC, fetchedAt, periodType: 'ANNUAL', currency: normalized.currency } });
    }
    await this.db.company.update({ where: { id: company.id }, data: { secFactsFetchedAt: fetchedAt } });
  }

  private profileRecord(profile: CompanyProfile, fetchedAt: Date) { return { name: profile.name, exchange: profile.exchange, assetType: profile.assetType, cik: profile.cik, sector: profile.sector, industry: profile.industry, country: profile.country, description: profile.description, marketCap: profile.marketCap, profileSource: this.marketSource, profileFetchedAt: fetchedAt }; }
  private priceRecord(value: HistoricalPrice) { return { open: value.open, high: value.high, low: value.low, close: value.close, adjustedClose: value.adjustedClose, volume: BigInt(value.volume) }; }
  private priceRows(rows: any[]): HistoricalPrice[] { return rows.map(row => ({ date: isoDay(row.date), open: Number(row.open), high: Number(row.high), low: Number(row.low), close: Number(row.close), adjustedClose: numeric(row.adjustedClose), volume: Number(row.volume) })); }
  private earningsRecord(value: EarningsData) { return { reportedDate: value.reportedDate ? day(value.reportedDate) : null, estimatedEps: value.estimatedEps, reportedEps: value.reportedEps, estimatedRevenue: value.estimatedRevenue, reportedRevenue: value.reportedRevenue, surprise: value.surprise }; }
  private earningsRows(rows: any[]): EarningsData[] { return rows.map(row => ({ fiscalDate: isoDay(row.fiscalDate), reportedDate: row.reportedDate ? isoDay(row.reportedDate) : null, estimatedEps: row.estimatedEps, reportedEps: row.reportedEps, estimatedRevenue: numeric(row.estimatedRevenue), reportedRevenue: numeric(row.reportedRevenue), surprise: row.surprise })); }
  private filingRecord(item: any) { return { formType: item.formType, filingDate: day(item.filingDate), reportDate: item.reportDate ? day(item.reportDate) : null, primaryDocument: item.primaryDocument, filingUrl: item.filingUrl }; }
  private filingRows(rows: any[]) { return rows.map(row => ({ accessionNumber: row.accessionNumber, formType: row.formType, filingDate: isoDay(row.filingDate), reportDate: row.reportDate ? isoDay(row.reportDate) : null, primaryDocument: row.primaryDocument, filingUrl: row.filingUrl })); }
  private fundamentalRow(symbol: string, row: any): Fundamentals { return { symbol, asOfDate: isoDay(row.asOfDate), revenue: numeric(row.revenue), revenueGrowth: row.revenueGrowth, grossProfit: numeric(row.grossProfit), grossMargin: row.grossMargin, operatingIncome: numeric(row.operatingIncome), operatingMargin: row.operatingMargin, netIncome: numeric(row.netIncome), eps: row.eps, epsGrowth: row.epsGrowth, freeCashFlow: numeric(row.freeCashFlow), cash: numeric(row.cash), totalDebt: numeric(row.totalDebt), sharesOutstanding: numeric(row.sharesOutstanding), peRatio: row.peRatio, forwardPe: row.forwardPe, pegRatio: row.pegRatio, priceToSales: row.priceToSales, priceToBook: row.priceToBook, roe: row.roe, roic: row.roic, debtToEquity: row.debtToEquity, marketCap: null }; }
  private normalizeFundamentals(symbol: string, profile: CompanyProfile, latest: FinancialStatement, prior: FinancialStatement | undefined, balance: FinancialStatement | undefined, cash: FinancialStatement | undefined, earnings: EarningsData[]): Fundamentals { return { symbol, asOfDate: latest.fiscalDate, revenue: latest.revenue ?? null, revenueGrowth: growth(latest.revenue, prior?.revenue), grossProfit: latest.grossProfit ?? null, grossMargin: latest.grossProfit != null && latest.revenue ? latest.grossProfit / latest.revenue : null, operatingIncome: latest.operatingIncome ?? null, operatingMargin: latest.operatingIncome != null && latest.revenue ? latest.operatingIncome / latest.revenue : null, netIncome: latest.netIncome ?? null, eps: earnings[0]?.reportedEps ?? null, epsGrowth: earnings[0]?.reportedEps != null && earnings[4]?.reportedEps != null ? growth(earnings[0].reportedEps, earnings[4].reportedEps) : null, freeCashFlow: cash?.operatingCashFlow != null ? cash.operatingCashFlow - Math.abs(cash.capitalExpenditure ?? 0) : null, cash: balance?.cash ?? null, totalDebt: balance?.totalDebt ?? null, sharesOutstanding: profile.sharesOutstanding ?? null, peRatio: profile.peRatio ?? null, forwardPe: profile.forwardPe ?? null, pegRatio: profile.pegRatio ?? null, priceToSales: profile.priceToSales ?? null, priceToBook: profile.priceToBook ?? null, roe: profile.roe ?? null, roic: null, debtToEquity: null, marketCap: profile.marketCap }; }
  private normalizeSecFacts(symbol: string, payload: Record<string, unknown>): { fundamentals: Fundamentals; currency: string | null } | null {
    const gaap = (payload as any)?.facts?.['us-gaap']; if (!gaap) return null;
    const annual = (concepts: string[], unit = 'USD') => { for (const concept of concepts) { const rows = gaap[concept]?.units?.[unit]; if (Array.isArray(rows)) { const values = rows.filter((row: any) => row.form === '10-K' && row.fp === 'FY' && typeof row.val === 'number' && /^\d{4}-\d{2}-\d{2}$/.test(row.end)).sort((a: any, b: any) => b.end.localeCompare(a.end) || b.filed.localeCompare(a.filed)); const unique = [...new Map(values.map((row: any) => [row.end, row])).values()] as any[]; if (unique.length) return unique; } } return [] as any[]; };
    const revenueRows = annual(['RevenueFromContractWithCustomerExcludingAssessedTax', 'Revenues', 'SalesRevenueNet']); const netRows = annual(['NetIncomeLoss', 'ProfitLoss']); const latest = revenueRows[0] ?? netRows[0]; if (!latest) return null;
    const current = (concepts: string[], unit = 'USD') => annual(concepts, unit)[0]?.val ?? null; const revenue = revenueRows[0]?.val ?? null; const grossProfit = current(['GrossProfit']); const operatingIncome = current(['OperatingIncomeLoss']); const operatingCash = current(['NetCashProvidedByUsedInOperatingActivities']); const capex = current(['PaymentsToAcquirePropertyPlantAndEquipment']);
    return { currency: 'USD', fundamentals: { symbol, asOfDate: latest.end, revenue, revenueGrowth: growth(revenue, revenueRows[1]?.val ?? null), grossProfit, grossMargin: grossProfit != null && revenue ? grossProfit / revenue : null, operatingIncome, operatingMargin: operatingIncome != null && revenue ? operatingIncome / revenue : null, netIncome: netRows[0]?.val ?? null, eps: current(['EarningsPerShareDiluted'], 'USD/shares'), epsGrowth: null, freeCashFlow: operatingCash != null ? operatingCash - Math.abs(capex ?? 0) : null, cash: current(['CashAndCashEquivalentsAtCarryingValue', 'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents']), totalDebt: current(['LongTermDebtAndFinanceLeaseObligations', 'LongTermDebt']), sharesOutstanding: current(['EntityCommonStockSharesOutstanding'], 'shares'), peRatio: null, forwardPe: null, pegRatio: null, priceToSales: null, priceToBook: null, roe: null, roic: null, debtToEquity: null, marketCap: null } };
  }
  private fundamentalRecord(f: Fundamentals) { const { symbol: _symbol, asOfDate: _date, marketCap: _cap, ...record } = f; return record; }
}

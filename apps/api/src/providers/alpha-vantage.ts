import type { CompanyProfile, EarningsData, EtfProfile, FinancialStatement, HistoricalPrice, MarketDataProvider, SymbolSearchResult } from '@market-beacon/shared';
import { ProviderError } from '../errors.js';

type Json = Record<string, any>;
const numberOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '' || value === 'None' || value === 'null' || value === '-' || (typeof value === 'string' && value.trim().toLowerCase() === 'none')) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};
const percentOrNull = (value: unknown) => typeof value === 'string' && value.endsWith('%') ? numberOrNull(value.slice(0, -1)) : numberOrNull(value);

export class AlphaVantageProvider implements MarketDataProvider {
  readonly providerId = 'ALPHA_VANTAGE' as const;
  constructor(private readonly apiKey: string, private readonly fetcher: typeof fetch = fetch) {}
  getDailyPriceCapabilities() { return { supportsDateRange: false, maxSessions: 100 }; }

  private async request(fn: string, symbol?: string, extra: Record<string, string> = {}): Promise<Json> {
    const params = new URLSearchParams({ function: fn, apikey: this.apiKey, ...extra });
    if (symbol) params.set('symbol', symbol.toUpperCase());
    let response: Response;
    try { response = await this.fetcher(`https://www.alphavantage.co/query?${params}`); }
    catch { throw new ProviderError('Alpha Vantage is currently unreachable.', 'NETWORK_ERROR', 'ALPHA_VANTAGE', true); }
    if (!response.ok) {
      const retryAfter = response.headers.get('retry-after');
      const retryAfterMs = retryAfter && Number.isFinite(Number(retryAfter)) ? Number(retryAfter) * 1000 : undefined;
      throw new ProviderError(`Alpha Vantage returned HTTP ${response.status}.`, response.status === 429 ? 'RATE_LIMITED' : 'NETWORK_ERROR', 'ALPHA_VANTAGE', response.status >= 500 || response.status === 429, retryAfterMs);
    }
    let data: Json;
    try { data = await response.json() as Json; } catch { throw new ProviderError('Alpha Vantage returned malformed JSON.', 'DATA_VALIDATION_ERROR'); }
    const notice = String(data.Note ?? data.Information ?? '');
    if (/api.?key.*invalid|invalid.*api.?key/i.test(notice)) throw new ProviderError('Alpha Vantage rejected the configured API key.', 'AUTHENTICATION_ERROR');
    if (data.Note || /rate|frequency|requests per day|call volume/i.test(notice)) throw new ProviderError('Alpha Vantage rate limit reached. Retry after the provider quota resets.', 'RATE_LIMITED', 'ALPHA_VANTAGE', true);
    if (data.Information) throw new ProviderError('Alpha Vantage could not provide this dataset for the current plan.', 'PROVIDER_ERROR');
    if (data['Error Message']) throw new ProviderError('Alpha Vantage did not recognize that symbol.', 'INVALID_SYMBOL');
    return data;
  }

  async searchSymbols(query: string): Promise<SymbolSearchResult[]> {
    const data = await this.request('SYMBOL_SEARCH', undefined, { keywords: query });
    return (data.bestMatches ?? []).map((row: Json) => ({ symbol: row['1. symbol'], name: row['2. name'], exchange: row['4. region'] ?? null, assetType: /ETF/i.test(row['3. type']) ? 'ETF' : 'STOCK', country: row['4. region'] ?? null }));
  }

  async getDailyPrices(symbol: string, range: { startDate?: string; endDate?: string } = {}): Promise<HistoricalPrice[]> {
    const data = await this.request('TIME_SERIES_DAILY', symbol, { outputsize: 'compact' });
    const series = data['Time Series (Daily)'];
    if (!series || typeof series !== 'object') throw new ProviderError('Daily price data is unavailable for this symbol.', 'DATA_VALIDATION_ERROR');
    return Object.entries(series).map(([date, raw]) => {
      const row = raw as Json;
      const open = numberOrNull(row['1. open']); const high = numberOrNull(row['2. high']); const low = numberOrNull(row['3. low']); const close = numberOrNull(row['4. close']); const volume = numberOrNull(row['5. volume']);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || open === null || high === null || low === null || close === null || volume === null || volume < 0 || high < low) throw new ProviderError(`Alpha Vantage returned invalid OHLCV data for ${date}.`, 'DATA_VALIDATION_ERROR');
      return { date, open, high, low, close, adjustedClose: null, volume };
    }).sort((a, b) => a.date.localeCompare(b.date)).filter(item => (!range.startDate || item.date >= range.startDate) && (!range.endDate || item.date <= range.endDate));
  }

  async getCompanyProfile(symbol: string): Promise<CompanyProfile> {
    const row = await this.request('OVERVIEW', symbol);
    if (!row.Symbol) throw new ProviderError('Company overview is unavailable for this symbol.', 'INVALID_SYMBOL');
    return { symbol: row.Symbol, name: row.Name ?? row.Symbol, exchange: row.Exchange ?? null, assetType: row.AssetType === 'ETF' ? 'ETF' : 'STOCK', cik: row.CIK?.padStart(10, '0') ?? null, sector: row.Sector ?? null, industry: row.Industry ?? null, country: row.Country ?? null, marketCap: numberOrNull(row.MarketCapitalization), description: row.Description ?? null, sharesOutstanding: numberOrNull(row.SharesOutstanding), peRatio: numberOrNull(row.PERatio), forwardPe: numberOrNull(row.ForwardPE), pegRatio: numberOrNull(row.PEGRatio), priceToSales: numberOrNull(row.PriceToSalesRatioTTM), priceToBook: numberOrNull(row.PriceToBookRatio), roe: numberOrNull(row.ReturnOnEquityTTM) };
  }

  async getEarnings(symbol: string): Promise<EarningsData[]> {
    const data = await this.request('EARNINGS', symbol);
    return (data.quarterlyEarnings ?? []).map((row: Json) => ({ fiscalDate: row.fiscalDateEnding, reportedDate: row.reportedDate ?? null, estimatedEps: numberOrNull(row.estimatedEPS), reportedEps: numberOrNull(row.reportedEPS), estimatedRevenue: null, reportedRevenue: null, surprise: numberOrNull(row.surprisePercentage) }));
  }

  private async statements(fn: string, symbol: string): Promise<Json[]> { const data = await this.request(fn, symbol); return data.annualReports ?? []; }
  async getIncomeStatements(symbol: string): Promise<FinancialStatement[]> { return (await this.statements('INCOME_STATEMENT', symbol)).map(row => ({ fiscalDate: row.fiscalDateEnding, period: 'annual', currency: row.reportedCurrency ?? null, revenue: numberOrNull(row.totalRevenue), grossProfit: numberOrNull(row.grossProfit), operatingIncome: numberOrNull(row.operatingIncome), netIncome: numberOrNull(row.netIncome) })); }
  async getBalanceSheets(symbol: string): Promise<FinancialStatement[]> { return (await this.statements('BALANCE_SHEET', symbol)).map(row => ({ fiscalDate: row.fiscalDateEnding, period: 'annual', cash: numberOrNull(row.cashAndCashEquivalentsAtCarryingValue), totalDebt: numberOrNull(row.shortLongTermDebtTotal ?? row.longTermDebt) })); }
  async getCashFlows(symbol: string): Promise<FinancialStatement[]> { return (await this.statements('CASH_FLOW', symbol)).map(row => ({ fiscalDate: row.fiscalDateEnding, period: 'annual', operatingCashFlow: numberOrNull(row.operatingCashflow), capitalExpenditure: numberOrNull(row.capitalExpenditures) })); }

  async getEtfProfile(symbol: string): Promise<EtfProfile | null> {
    try {
      const data = await this.request('ETF_PROFILE', symbol);
      if (!data.symbol) return null;
      return { symbol: data.symbol, netAssets: numberOrNull(data.net_assets), expenseRatio: percentOrNull(data.net_expense_ratio), holdings: (data.holdings ?? []).map((row: Json) => ({ symbol: row.symbol, name: row.description, weight: percentOrNull(row.weight) })) };
    } catch (error) { if (error instanceof ProviderError && error.code === 'PROVIDER_ERROR') return null; throw error; }
  }
}

export const alphaVantageInternals = { numberOrNull, percentOrNull };

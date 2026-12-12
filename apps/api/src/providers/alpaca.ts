import type {
  CompanyProfile, CorporateAction, EarningsData, EtfProfile, FinancialStatement,
  HistoricalPrice, HistoricalPriceRequest, MarketDataProvider, SymbolSearchResult
} from '@market-beacon/shared';
import { ProviderError } from '../errors.js';

type Json = Record<string, unknown>;
type AlpacaBar = { t?: unknown; o?: unknown; h?: unknown; l?: unknown; c?: unknown; v?: unknown };

const BASE_URL = 'https://data.alpaca.markets';
const number = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};
const marketDate = (value: unknown): string | null => {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) return null;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date(value));
  const get = (type: string) => parts.find(part => part.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
};
const isoDate = (value: unknown): string | null => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;

export interface AlpacaRateLimitSnapshot { limit: number | null; remaining: number | null; reset: string | null; retryAfterSeconds: number | null }
export interface AlpacaProviderOptions { feed?: 'iex' | 'sip'; fetcher?: typeof fetch }

export class AlpacaProvider implements MarketDataProvider {
  readonly providerId = 'ALPACA' as const;
  private readonly fetcher: typeof fetch;
  private readonly feed: 'iex' | 'sip';
  private rateLimit: AlpacaRateLimitSnapshot = { limit: null, remaining: null, reset: null, retryAfterSeconds: null };

  constructor(private readonly apiKey: string, private readonly apiSecret: string, options: AlpacaProviderOptions = {}) {
    this.fetcher = options.fetcher ?? fetch;
    this.feed = options.feed ?? 'iex';
  }

  getDailyPriceCapabilities() { return { supportsDateRange: true, maxSessions: null }; }
  getRateLimitSnapshot() { return { ...this.rateLimit }; }

  private async request(path: string, params: URLSearchParams): Promise<Json> {
    let response: Response;
    try {
      response = await this.fetcher(`${BASE_URL}${path}?${params}`, { headers: { 'APCA-API-KEY-ID': this.apiKey, 'APCA-API-SECRET-KEY': this.apiSecret } });
    } catch {
      throw new ProviderError('Alpaca is currently unreachable.', 'NETWORK_ERROR', 'ALPACA', true);
    }
    const retryAfter = number(response.headers.get('retry-after'));
    this.rateLimit = {
      limit: number(response.headers.get('x-ratelimit-limit')),
      remaining: number(response.headers.get('x-ratelimit-remaining')),
      reset: response.headers.get('x-ratelimit-reset'),
      retryAfterSeconds: retryAfter
    };
    if (!response.ok) {
      const code = response.status === 429 ? 'RATE_LIMITED' : response.status === 401 || response.status === 403 ? 'AUTHENTICATION_ERROR' : response.status === 400 || response.status === 422 ? 'INVALID_REQUEST' : 'PROVIDER_ERROR';
      throw new ProviderError(`Alpaca returned HTTP ${response.status}.`, code, 'ALPACA', response.status === 429 || response.status >= 500, retryAfter == null ? undefined : retryAfter * 1000);
    }
    try { return await response.json() as Json; }
    catch { throw new ProviderError('Alpaca returned malformed JSON.', 'DATA_VALIDATION_ERROR', 'ALPACA'); }
  }

  async getDailyPrices(symbol: string, request: HistoricalPriceRequest = {}): Promise<HistoricalPrice[]> {
    const normalized = symbol.trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9.-]{0,14}$/.test(normalized)) throw new ProviderError('The requested symbol is invalid.', 'INVALID_REQUEST', 'ALPACA');
    const params = new URLSearchParams({ symbols: normalized, timeframe: '1Day', limit: '10000', sort: 'asc', feed: this.feed, adjustment: (request.adjustment ?? 'RAW').toLowerCase() });
    if (request.startDate) params.set('start', request.startDate);
    if (request.endDate) params.set('end', request.endDate);
    const prices: HistoricalPrice[] = [];
    let token: string | null = null;
    do {
      if (token) params.set('page_token', token); else params.delete('page_token');
      const payload = await this.request('/v2/stocks/bars', params);
      const barsBySymbol = payload.bars as Record<string, AlpacaBar[]> | undefined;
      const bars = barsBySymbol?.[normalized];
      if (!barsBySymbol || !Array.isArray(bars)) throw new ProviderError('Alpaca returned a malformed bars response.', 'DATA_VALIDATION_ERROR', 'ALPACA');
      for (const row of bars) {
        const date = marketDate(row.t); const open = number(row.o); const high = number(row.h); const low = number(row.l); const close = number(row.c); const volume = number(row.v);
        if (!date || open == null || high == null || low == null || close == null || volume == null || open <= 0 || close <= 0 || low <= 0 || high <= 0 || volume < 0 || low > Math.min(open, close) || high < Math.max(open, close) || low > high) {
          throw new ProviderError('Alpaca returned invalid OHLCV data.', 'DATA_VALIDATION_ERROR', 'ALPACA');
        }
        prices.push({ date, open, high, low, close, adjustedClose: request.adjustment && request.adjustment !== 'RAW' ? close : null, volume });
      }
      token = typeof payload.next_page_token === 'string' && payload.next_page_token ? payload.next_page_token : null;
    } while (token);
    return [...new Map(prices.sort((a, b) => a.date.localeCompare(b.date)).map(item => [item.date, item])).values()];
  }

  async getCorporateActions(symbols: string[], range: { startDate: string; endDate: string }): Promise<CorporateAction[]> {
    const params = new URLSearchParams({ symbols: symbols.map(value => value.toUpperCase()).join(','), start: range.startDate, end: range.endDate, limit: '1000', sort: 'asc' });
    const result: CorporateAction[] = [];
    let token: string | null = null;
    do {
      if (token) params.set('page_token', token); else params.delete('page_token');
      const payload = await this.request('/v1/corporate-actions', params);
      const groups = payload.corporate_actions as Record<string, Json[]> | undefined;
      if (!groups || typeof groups !== 'object') throw new ProviderError('Alpaca returned a malformed corporate-actions response.', 'DATA_VALIDATION_ERROR', 'ALPACA');
      for (const [group, rows] of Object.entries(groups)) for (const row of rows ?? []) {
        if (!['cash_dividends', 'forward_splits', 'reverse_splits'].includes(group)) continue;
        const symbol = typeof row.symbol === 'string' ? row.symbol.toUpperCase() : null;
        const effectiveDate = isoDate(row.ex_date ?? row.process_date ?? row.payable_date);
        const id = typeof row.id === 'string' ? row.id : null;
        if (!symbol || !effectiveDate || !id) throw new ProviderError('Alpaca returned an invalid corporate action.', 'DATA_VALIDATION_ERROR', 'ALPACA');
        result.push({
          id, symbol, type: group === 'cash_dividends' ? 'CASH_DIVIDEND' : group === 'forward_splits' ? 'FORWARD_SPLIT' : 'REVERSE_SPLIT', effectiveDate,
          exDate: isoDate(row.ex_date), payableDate: isoDate(row.payable_date), cashAmount: number(row.rate ?? row.cash),
          splitFrom: number(row.old_rate ?? row.from), splitTo: number(row.new_rate ?? row.to)
        });
      }
      token = typeof payload.next_page_token === 'string' && payload.next_page_token ? payload.next_page_token : null;
    } while (token);
    return result;
  }

  private unsupported(name: string): never { throw new ProviderError(`Alpaca Market Data does not supply ${name}.`, 'PROVIDER_ERROR', 'ALPACA'); }
  async searchSymbols(_query: string): Promise<SymbolSearchResult[]> { return this.unsupported('symbol search'); }
  async getCompanyProfile(_symbol: string): Promise<CompanyProfile> { return this.unsupported('company profiles'); }
  async getEarnings(_symbol: string): Promise<EarningsData[]> { return this.unsupported('earnings'); }
  async getIncomeStatements(_symbol: string): Promise<FinancialStatement[]> { return this.unsupported('income statements'); }
  async getBalanceSheets(_symbol: string): Promise<FinancialStatement[]> { return this.unsupported('balance sheets'); }
  async getCashFlows(_symbol: string): Promise<FinancialStatement[]> { return this.unsupported('cash-flow statements'); }
  async getEtfProfile(_symbol: string): Promise<EtfProfile | null> { return null; }
}

export const alpacaInternals = { marketDate, number };

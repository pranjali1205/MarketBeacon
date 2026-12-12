export type AssetType = 'STOCK' | 'ETF';
export type OpportunityClassification = 'ATTRACTIVE_PULLBACK' | 'WATCH' | 'NEUTRAL' | 'HIGH_RISK' | 'INSUFFICIENT_DATA';
export type RiskClassification = 'HIGH_DOWNSIDE_RISK' | 'ELEVATED_RISK' | 'NORMAL' | 'INSUFFICIENT_DATA';

export interface SymbolSearchResult { symbol: string; name: string; exchange: string | null; assetType: AssetType; country: string | null }
export interface CompanyProfile { symbol: string; name: string; exchange: string | null; assetType: AssetType; cik: string | null; sector: string | null; industry: string | null; country: string | null; marketCap: number | null; description: string | null; sharesOutstanding?: number | null; peRatio?: number | null; forwardPe?: number | null; pegRatio?: number | null; priceToSales?: number | null; priceToBook?: number | null; roe?: number | null }
export interface HistoricalPrice { date: string; open: number; high: number; low: number; close: number; adjustedClose: number | null; volume: number }
export interface Fundamentals { symbol: string; asOfDate: string; revenue: number | null; revenueGrowth: number | null; grossProfit: number | null; grossMargin: number | null; operatingIncome: number | null; operatingMargin: number | null; netIncome: number | null; eps: number | null; epsGrowth: number | null; freeCashFlow: number | null; cash: number | null; totalDebt: number | null; sharesOutstanding: number | null; peRatio: number | null; forwardPe: number | null; pegRatio: number | null; priceToSales: number | null; priceToBook: number | null; roe: number | null; roic: number | null; debtToEquity: number | null; marketCap: number | null }
export interface EarningsData { fiscalDate: string; reportedDate: string | null; estimatedEps: number | null; reportedEps: number | null; estimatedRevenue: number | null; reportedRevenue: number | null; surprise: number | null }
export interface FilingData { accessionNumber: string; formType: string; filingDate: string; reportDate: string | null; primaryDocument: string | null; filingUrl: string }
export interface EtfProfile { symbol: string; netAssets: number | null; expenseRatio: number | null; holdings: Array<{ symbol: string; name: string; weight: number | null }> }
export interface FinancialStatement { fiscalDate: string; period: string; currency?: string | null; revenue?: number | null; grossProfit?: number | null; operatingIncome?: number | null; netIncome?: number | null; cash?: number | null; totalDebt?: number | null; operatingCashFlow?: number | null; capitalExpenditure?: number | null }
export type MarketDataSource = 'ALPHA_VANTAGE' | 'ALPACA';
export type PriceAdjustment = 'RAW' | 'SPLIT' | 'DIVIDEND' | 'ALL';
export interface HistoricalPriceRequest { startDate?: string; endDate?: string; adjustment?: PriceAdjustment }
export interface CorporateAction { id: string; symbol: string; type: 'CASH_DIVIDEND' | 'FORWARD_SPLIT' | 'REVERSE_SPLIT'; effectiveDate: string; exDate: string | null; payableDate: string | null; cashAmount: number | null; splitFrom: number | null; splitTo: number | null }

export interface MarketDataProvider {
  readonly providerId: MarketDataSource;
  searchSymbols(query: string): Promise<SymbolSearchResult[]>;
  getDailyPrices(symbol: string, range?: HistoricalPriceRequest): Promise<HistoricalPrice[]>;
  getCompanyProfile(symbol: string): Promise<CompanyProfile>;
  getEarnings(symbol: string): Promise<EarningsData[]>;
  getIncomeStatements(symbol: string): Promise<FinancialStatement[]>;
  getBalanceSheets(symbol: string): Promise<FinancialStatement[]>;
  getCashFlows(symbol: string): Promise<FinancialStatement[]>;
  getEtfProfile(symbol: string): Promise<EtfProfile | null>;
  getDailyPriceCapabilities?(): { supportsDateRange: boolean; maxSessions: number | null };
  getCorporateActions?(symbols: string[], range: { startDate: string; endDate: string }): Promise<CorporateAction[]>;
}

export interface ScoreBreakdown { quality: number | null; growth: number | null; valuation: number | null; pullback: number | null; risk: number | null; overall: number | null }
export interface AnalysisResult { scores: ScoreBreakdown; confidence: number; classification: OpportunityClassification; riskClassification: RiskClassification; priceChange: number | null; reasons: string[]; risks: string[] }

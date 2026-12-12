import type { AnalysisResult, Fundamentals, HistoricalPrice, OpportunityClassification } from '@market-beacon/shared';
import type { CoverageSummary } from '../dataset-coverage.js';

export const BACKTEST_VERSION = 'stage-2c5-v2';
export const HORIZONS = [5, 20, 60] as const;
export type Horizon = typeof HORIZONS[number];

export interface PointInTimeFundamental { data: Fundamentals; periodEnd: string; availableAt: string; source: string; availabilityRule: 'FILING_DATE' | 'REPORTED_DATE' | 'FETCHED_AT_FALLBACK' }
export interface PointInTimeEarnings { fiscalDate: string; reportedDate: string | null; availableAt: string; reportedEps: number | null; estimatedEps: number | null; source: string }
export interface PointInTimeFiling { accessionNumber: string; formType: string; reportDate: string | null; availableAt: string }
export interface BacktestDataset { symbol: string; prices: HistoricalPrice[]; fundamentals: PointInTimeFundamental[]; earnings: PointInTimeEarnings[]; filings: PointInTimeFiling[]; coverages?: CoverageSummary[] }
export interface HorizonOutcome { tradingDays: Horizon; return: number | null; benchmarkReturn: number | null; relativeReturn: number | null; maximumDrawdown: number | null; positive: boolean | null; underperformedBenchmark: boolean | null }
export interface BacktestResult {
  symbol: string; evaluationDate: string; score: number | null; confidence: number; classification: OpportunityClassification;
  scores: AnalysisResult['scores']; reasons: string[]; risks: string[]; entryPrice: number; benchmarkEntryPrice: number | null;
  outcomes: Record<Horizon, HorizonOutcome>; maximumDrawdown: number | null; dataCompleteness: number; backtestVersion: string;
  fundamentalPeriodEnd: string | null; fundamentalAvailableAt: string | null;
}
export interface IncompleteEvaluation { evaluationDate: string; status: 'INCOMPLETE_DATA'; expectedSessions: number; availableSessions: number; missingSessions: string[]; coveragePercent: number; reason: string }
export interface AvailabilityReport { totalMarketDates: number; expectedSessions: number; availableSessions: number; missingSessions: number; coveragePercent: number; eligibleEvaluationDates: number; insufficientEvaluations: number; incomplete: IncompleteEvaluation[]; sufficientPriceHistory: number; sufficientFundamentals: number; sufficientScoringInputs: number; completeForwardOutcomes: number }
export interface ClassificationSummary { classification: string; sampleCount: number; averageReturn20D: number | null; medianReturn20D: number | null; winRate20D: number | null; averageRelativeReturn20D: number | null; worstMaximumDrawdown: number | null }
export interface BacktestReport { version: string; generatedAt: string; range: { start: string; end: string }; benchmark: string; benchmarkBuyAndHold: { startDate: string | null; endDate: string | null; return: number | null; maximumDrawdown: number | null }; symbols: string[]; availability: Record<string, AvailabilityReport>; results: BacktestResult[]; summaries: ClassificationSummary[]; randomBaseline: ClassificationSummary | null; warnings: string[] }

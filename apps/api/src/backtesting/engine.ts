import { calculateOpportunity } from '../scoring/engine.js';
import { selectFundamental, stripUnsafeHistoricalValuation } from './point-in-time.js';
import { calculateHorizonOutcome, maximumDrawdown, priceOnDate, simpleReturn } from './outcomes.js';
import { BACKTEST_VERSION, HORIZONS, type AvailabilityReport, type BacktestDataset, type BacktestReport, type BacktestResult, type ClassificationSummary } from './types.js';
import { calculatePriceCoverage } from '../dataset-coverage.js';
import { getExpectedTradingSessions, getTradingSessionWindow } from '../trading-calendar.js';

const mean = (values: number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
const median = (values: number[]) => { if (!values.length) return null; const sorted = [...values].sort((a, b) => a - b); const middle = Math.floor(sorted.length / 2); return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2; };

export function summarize(classification: string, results: BacktestResult[]): ClassificationSummary {
  const returns = results.map(item => item.outcomes[20].return).filter((v): v is number => v !== null);
  const relatives = results.map(item => item.outcomes[20].relativeReturn).filter((v): v is number => v !== null);
  const drawdowns = results.map(item => item.maximumDrawdown).filter((v): v is number => v !== null);
  return { classification, sampleCount: results.length, averageReturn20D: mean(returns), medianReturn20D: median(returns), winRate20D: returns.length ? returns.filter(value => value > 0).length / returns.length : null, averageRelativeReturn20D: mean(relatives), worstMaximumDrawdown: drawdowns.length ? Math.min(...drawdowns) : null };
}

export function runBacktest(datasets: BacktestDataset[], benchmark: BacktestDataset, start: string, end: string): BacktestReport {
  const results: BacktestResult[] = []; const availability: Record<string, AvailabilityReport> = {};
  for (const dataset of datasets) {
    const expectedEvaluationDates = getExpectedTradingSessions(start, end); const priceByDate = new Map(dataset.prices.map(item => [item.date, item])); const benchmarkByDate = new Map(benchmark.prices.map(item => [item.date, item]));
    const recordedReasons = new Map(dataset.coverages?.flatMap(item => item.missing.map(missing => [missing.date, missing.reason] as const)) ?? []);
    const rangeCoverage = calculatePriceCoverage(start, end, priceByDate.keys(), recordedReasons);
    const stats: AvailabilityReport = { totalMarketDates: rangeCoverage.availableSessions, expectedSessions: rangeCoverage.expectedSessions, availableSessions: rangeCoverage.availableSessions, missingSessions: rangeCoverage.missingSessions, coveragePercent: rangeCoverage.coveragePercent, eligibleEvaluationDates: 0, insufficientEvaluations: 0, incomplete: [], sufficientPriceHistory: 0, sufficientFundamentals: 0, sufficientScoringInputs: 0, completeForwardOutcomes: 0 };
    for (const evaluationDate of expectedEvaluationDates) {
      const requiredDates = getTradingSessionWindow(evaluationDate, 29, 60); const missing = requiredDates.filter(date => !priceByDate.has(date) || !benchmarkByDate.has(date));
      if (missing.length) {
        stats.insufficientEvaluations++; const available = requiredDates.length - missing.length;
        stats.incomplete.push({ evaluationDate, status: 'INCOMPLETE_DATA', expectedSessions: requiredDates.length, availableSessions: available, missingSessions: missing, coveragePercent: Number(((available / requiredDates.length) * 100).toFixed(2)), reason: missing.map(date => `${date}: ${recordedReasons.get(date) ?? 'DATA_NOT_REQUESTED'}`).join('; ') });
        continue;
      }
      const requiredPrices = requiredDates.map(date => priceByDate.get(date)!); const requiredBenchmark = requiredDates.map(date => benchmarkByDate.get(date)!); const price = requiredPrices[29]!;
      stats.eligibleEvaluationDates++; const historicalPrices = requiredPrices.slice(0, 30); if (historicalPrices.length === 30) stats.sufficientPriceHistory++;
      const selected = selectFundamental(dataset.fundamentals, price.date); if (selected) stats.sufficientFundamentals++;
      const analysis = calculateOpportunity(stripUnsafeHistoricalValuation(selected), historicalPrices); if (analysis.classification !== 'INSUFFICIENT_DATA') stats.sufficientScoringInputs++;
      const benchmarkEntry = priceOnDate(requiredBenchmark, price.date);
      const outcomes = Object.fromEntries(HORIZONS.map(horizon => [horizon, calculateHorizonOutcome(requiredPrices, 29, requiredBenchmark, horizon)])) as BacktestResult['outcomes'];
      if (outcomes[60].return !== null && outcomes[60].benchmarkReturn !== null) stats.completeForwardOutcomes++;
      results.push({ symbol: dataset.symbol, evaluationDate: price.date, score: analysis.scores.overall, confidence: analysis.confidence, classification: analysis.classification, scores: analysis.scores, reasons: analysis.reasons, risks: analysis.risks, entryPrice: price.close, benchmarkEntryPrice: benchmarkEntry?.close ?? null, outcomes, maximumDrawdown: outcomes[60].maximumDrawdown, dataCompleteness: analysis.confidence, backtestVersion: BACKTEST_VERSION, fundamentalPeriodEnd: selected?.periodEnd ?? null, fundamentalAvailableAt: selected?.availableAt ?? null });
    }
    availability[dataset.symbol] = stats;
  }
  const groups = new Map<string, BacktestResult[]>(); for (const item of results) groups.set(item.classification, [...(groups.get(item.classification) ?? []), item]);
  const summaries = [...groups.entries()].map(([key, values]) => summarize(key, values));
  const random = results.filter((_item, index) => index % 10 === 0);
  const benchmarkRange = benchmark.prices.filter(item => item.date >= start && item.date <= end);
  const benchmarkFirst = benchmarkRange[0]; const benchmarkLast = benchmarkRange.at(-1);
  const benchmarkBuyAndHold = { startDate: benchmarkFirst?.date ?? null, endDate: benchmarkLast?.date ?? null, return: benchmarkFirst && benchmarkLast ? simpleReturn(benchmarkFirst.close, benchmarkLast.close) : null, maximumDrawdown: maximumDrawdown(benchmarkRange.map(item => item.close)) };
  return { version: BACKTEST_VERSION, generatedAt: new Date().toISOString(), range: { start, end }, benchmark: benchmark.symbol, benchmarkBuyAndHold, symbols: datasets.map(item => item.symbol), availability, results, summaries, randomBaseline: random.length ? summarize('DETERMINISTIC_EVERY_10TH_DATE_BASELINE', random) : null, warnings: ['Results include insufficient-data evaluations for coverage analysis.', 'SPY is an initial benchmark; sector or style benchmarks may be more appropriate for some ETFs.', 'Historical performance does not guarantee future results.'] };
}

import type { HistoricalPrice } from '@market-beacon/shared';
import type { Horizon, HorizonOutcome } from './types.js';

export const simpleReturn = (entry: number, exit: number): number => (exit - entry) / entry;

export function maximumDrawdown(prices: number[]): number | null {
  if (!prices.length) return null;
  let peak = prices[0]!; let worst = 0;
  for (const price of prices) { peak = Math.max(peak, price); worst = Math.min(worst, (price - peak) / peak); }
  return worst;
}

export function priceOnDate(prices: HistoricalPrice[], date: string): HistoricalPrice | null { return prices.find(item => item.date === date) ?? null; }

export function calculateHorizonOutcome(prices: HistoricalPrice[], entryIndex: number, benchmark: HistoricalPrice[], horizon: Horizon): HorizonOutcome {
  const entry = prices[entryIndex]; const exit = prices[entryIndex + horizon];
  if (!entry || !exit) return { tradingDays: horizon, return: null, benchmarkReturn: null, relativeReturn: null, maximumDrawdown: null, positive: null, underperformedBenchmark: null };
  const benchmarkEntry = priceOnDate(benchmark, entry.date); const benchmarkExit = priceOnDate(benchmark, exit.date);
  const assetReturn = simpleReturn(entry.close, exit.close);
  const benchmarkReturn = benchmarkEntry && benchmarkExit ? simpleReturn(benchmarkEntry.close, benchmarkExit.close) : null;
  return { tradingDays: horizon, return: assetReturn, benchmarkReturn, relativeReturn: benchmarkReturn === null ? null : assetReturn - benchmarkReturn, maximumDrawdown: maximumDrawdown(prices.slice(entryIndex, entryIndex + horizon + 1).map(item => item.close)), positive: assetReturn > 0, underperformedBenchmark: benchmarkReturn === null ? null : assetReturn < benchmarkReturn };
}

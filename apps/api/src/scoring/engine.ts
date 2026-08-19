import type { AnalysisResult, Fundamentals, HistoricalPrice } from '@market-beacon/shared';
import { clamp, scoringWeights } from './config.js';

const valid = (value: number | null | undefined): value is number => value !== null && value !== undefined && Number.isFinite(value);
const add = (value: number | null | undefined, positive: (n: number) => boolean, points: number) => valid(value) ? (positive(value) ? points : 0) : null;

export function calculateOpportunity(f: Fundamentals | null, prices: HistoricalPrice[]): AnalysisResult {
  const recent = [...prices].sort((a, b) => a.date.localeCompare(b.date)).slice(-30);
  const latest = recent.at(-1);
  const prior = recent.at(-2);
  const high = recent.length ? Math.max(...recent.map(p => p.high)) : null;
  const distanceFromHigh = latest && high ? ((latest.close - high) / high) * 100 : null;
  const priceChange = latest && prior ? ((latest.close - prior.close) / prior.close) * 100 : null;
  const reasons: string[] = [];
  const risks: string[] = [];

  if (!f || prices.length < 5) return { scores: { quality: null, growth: null, valuation: null, pullback: prices.length >= 5 ? 20 : null, risk: null, overall: null }, confidence: 0, classification: 'INSUFFICIENT_DATA', riskClassification: 'INSUFFICIENT_DATA', priceChange, reasons: ['More price and fundamental data is needed'], risks: [] };

  const qualityParts = [add(f.grossMargin, n => n > 0.25, 25), add(f.operatingMargin, n => n > 0.12, 20), add(f.roe, n => n > 0.12, 20), add(f.roic, n => n > 0.10, 20), add(f.freeCashFlow, n => n > 0, 15)].filter(valid);
  const quality = qualityParts.length >= 2 ? clamp(qualityParts.reduce((a, b) => a + b, 0) * (100 / (qualityParts.length * 20))) : null;
  const growthParts = [add(f.revenueGrowth, n => n > 0, 50), add(f.epsGrowth, n => n > 0, 50)].filter(valid);
  const growth = growthParts.length ? clamp(growthParts.reduce((a, b) => a + b, 0) * (2 / growthParts.length)) : null;
  let valuation: number | null = [f.peRatio, f.forwardPe, f.priceToSales].some(valid) ? 50 : null;
  if (valuation !== null && valid(f.peRatio)) valuation += f.peRatio < 20 ? 25 : f.peRatio > 45 ? -25 : 0;
  if (valuation !== null && valid(f.forwardPe)) valuation += f.forwardPe < (f.peRatio ?? Infinity) ? 15 : f.forwardPe > 45 ? -15 : 0;
  if (valuation !== null && valid(f.priceToSales)) valuation += f.priceToSales < 4 ? 10 : f.priceToSales > 12 ? -15 : 0;
  if (valuation !== null) valuation = clamp(valuation);
  let pullback = 20;
  if (valid(distanceFromHigh)) pullback = clamp(Math.abs(Math.min(0, distanceFromHigh)) * 6 + (distanceFromHigh <= -5 ? 20 : 0));
  let risk = 10;
  if (valid(f.peRatio) && f.peRatio > 50) { risk += 25; risks.push(`P/E of ${f.peRatio.toFixed(1)} indicates a high valuation`); }
  if (valid(f.revenueGrowth) && f.revenueGrowth < 0) { risk += 20; risks.push('Revenue growth is negative'); }
  if (valid(f.epsGrowth) && f.epsGrowth < 0) { risk += 20; risks.push('EPS growth is negative'); }
  if (valid(f.debtToEquity) && f.debtToEquity > 2) { risk += 20; risks.push('Debt-to-equity is elevated'); }
  if (valid(f.operatingMargin) && f.operatingMargin < 0) { risk += 20; risks.push('Operating margin is negative'); }
  const returns = recent.slice(1).map((p, i) => Math.abs((p.close - recent[i]!.close) / recent[i]!.close));
  if (returns.length && returns.reduce((a, b) => a + b, 0) / returns.length > 0.035) { risk += 20; risks.push('Recent price volatility is unusually high'); }
  risk = clamp(risk);

  if (valid(distanceFromHigh) && distanceFromHigh <= -5) reasons.push(`Price is ${Math.abs(distanceFromHigh).toFixed(1)}% below its 30-day high`);
  if (valid(f.revenueGrowth) && f.revenueGrowth > 0) reasons.push('Revenue growth remains positive');
  if (valid(f.freeCashFlow) && f.freeCashFlow > 0) reasons.push('Free cash flow is positive');
  if (valid(f.forwardPe) && valid(f.peRatio) && f.forwardPe < f.peRatio) reasons.push('Forward P/E is below trailing P/E');
  if (quality !== null && quality >= 70) reasons.push('Available profitability indicators are strong');

  const fundamentalFields = [f.grossMargin, f.operatingMargin, f.roe, f.roic, f.freeCashFlow, f.revenueGrowth, f.epsGrowth, f.peRatio, f.forwardPe, f.priceToSales];
  const confidence = Math.round(((fundamentalFields.filter(valid).length / fundamentalFields.length) * 0.7 + Math.min(1, prices.length / 30) * 0.3) * 100) / 100;
  const candidates: Array<{ value: number | null; weight: number }> = [{ value: quality, weight: scoringWeights.quality }, { value: growth, weight: scoringWeights.growth }, { value: valuation, weight: scoringWeights.valuation }, { value: pullback, weight: scoringWeights.pullback }, { value: 100 - risk, weight: scoringWeights.risk }];
  const components = candidates.filter((item): item is { value: number; weight: number } => item.value !== null);
  const weightTotal = components.reduce((sum, item) => sum + item.weight, 0);
  const overall = confidence >= 0.45 && weightTotal ? clamp(components.reduce((sum, item) => sum + item.value * item.weight, 0) / weightTotal) : null;
  const riskClassification = risk >= 70 ? 'HIGH_DOWNSIDE_RISK' : risk >= 45 ? 'ELEVATED_RISK' : 'NORMAL';
  const classification = overall === null ? 'INSUFFICIENT_DATA' : risk >= 70 ? 'HIGH_RISK' : pullback >= 50 && overall >= 65 ? 'ATTRACTIVE_PULLBACK' : overall >= 55 ? 'WATCH' : 'NEUTRAL';
  return { scores: { quality, growth, valuation, pullback, risk, overall }, confidence, classification, riskClassification: overall === null ? 'INSUFFICIENT_DATA' : riskClassification, priceChange, reasons: overall === null ? ['Available data is insufficient for a reliable overall score'] : reasons.slice(0, 5), risks: risks.slice(0, 5) };
}

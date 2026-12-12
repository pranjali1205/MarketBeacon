import type { Fundamentals, HistoricalPrice } from '@market-beacon/shared';
import type { PrismaClient } from '@prisma/client';
import type { BacktestDataset, PointInTimeFundamental } from './types.js';
import type { CoverageSummary, MarketNotOpen, MissingSession } from '../dataset-coverage.js';

const isoDate = (value: Date) => value.toISOString().slice(0, 10);
const number = (value: unknown): number | null => value === null || value === undefined ? null : Number(value);

export async function loadDataset(db: PrismaClient, symbol: string): Promise<BacktestDataset> {
  const company = await db.company.findUnique({ where: { symbol }, include: { prices: { orderBy: { date: 'asc' } }, fundamentals: { orderBy: { asOfDate: 'asc' } }, earnings: { orderBy: { fiscalDate: 'asc' } }, filings: { orderBy: { filingDate: 'asc' } }, datasetCoverages: { where: { datasetType: 'DAILY_PRICES' }, orderBy: { checkedAt: 'desc' } } } });
  if (!company) return { symbol, prices: [], fundamentals: [], earnings: [], filings: [] };
  const prices: HistoricalPrice[] = company.prices.map(row => ({ date: isoDate(row.date), open: Number(row.open), high: Number(row.high), low: Number(row.low), close: Number(row.close), adjustedClose: number(row.adjustedClose), volume: Number(row.volume) }));
  const fundamentals: PointInTimeFundamental[] = company.fundamentals.map(row => {
    const matchingFiling = company.filings.find(filing => filing.reportDate && isoDate(filing.reportDate) === isoDate(row.asOfDate) && ['10-K', '10-Q', '20-F', '40-F'].includes(filing.formType));
    const source = row.source;
    const availableAt = matchingFiling ? isoDate(matchingFiling.filingDate) : row.fetchedAt.toISOString();
    const data: Fundamentals = { symbol, asOfDate: isoDate(row.asOfDate), revenue: number(row.revenue), revenueGrowth: row.revenueGrowth, grossProfit: number(row.grossProfit), grossMargin: row.grossMargin, operatingIncome: number(row.operatingIncome), operatingMargin: row.operatingMargin, netIncome: number(row.netIncome), eps: row.eps, epsGrowth: row.epsGrowth, freeCashFlow: number(row.freeCashFlow), cash: number(row.cash), totalDebt: number(row.totalDebt), sharesOutstanding: number(row.sharesOutstanding), peRatio: row.peRatio, forwardPe: row.forwardPe, pegRatio: row.pegRatio, priceToSales: row.priceToSales, priceToBook: row.priceToBook, roe: row.roe, roic: row.roic, debtToEquity: row.debtToEquity, marketCap: number(company.marketCap) };
    return { data, periodEnd: isoDate(row.asOfDate), availableAt, source, availabilityRule: matchingFiling ? 'FILING_DATE' : 'FETCHED_AT_FALLBACK' };
  });
  const earnings = company.earnings.map(item => ({ fiscalDate: isoDate(item.fiscalDate), reportedDate: item.reportedDate ? isoDate(item.reportedDate) : null, availableAt: item.reportedDate ? isoDate(item.reportedDate) : item.fetchedAt.toISOString(), reportedEps: item.reportedEps, estimatedEps: item.estimatedEps, source: item.source }));
  const filings = company.filings.map(item => ({ accessionNumber: item.accessionNumber, formType: item.formType, reportDate: item.reportDate ? isoDate(item.reportDate) : null, availableAt: isoDate(item.filingDate) }));
  const coverages: CoverageSummary[] = company.datasetCoverages.map(item => ({ status: item.status as CoverageSummary['status'], market: item.market as CoverageSummary['market'], startDate: isoDate(item.requestedStart), endDate: isoDate(item.requestedEnd), expectedSessions: item.expectedSessions, availableSessions: item.availableSessions, missingSessions: Array.isArray(item.missingSessions) ? item.missingSessions.length : 0, coveragePercent: item.coveragePercent, missing: (Array.isArray(item.missingSessions) ? item.missingSessions : []) as unknown as MissingSession[], marketNotOpen: (Array.isArray(item.marketNotOpen) ? item.marketNotOpen : []) as unknown as MarketNotOpen[], providerAccess: item.providerAccess as CoverageSummary['providerAccess'] }));
  return { symbol, prices, fundamentals, earnings, filings, coverages };
}

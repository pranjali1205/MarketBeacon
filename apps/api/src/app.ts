import Fastify from 'fastify';
import cors from '@fastify/cors';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import type { IngestionService } from './ingestion.js';
import { ProviderError } from './errors.js';
import { jsonSafe } from './serializers.js';
import type { MarketDataGateway } from './market-data-gateway.js';
import { DATA_FRESHNESS, freshnessState } from './data-freshness.js';

interface Dependencies { db: PrismaClient; gateway?: MarketDataGateway; ingestion: IngestionService; adminToken: string; webOrigin: string }
const symbolSchema = z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9.-]{0,9}$/);

export async function buildApp({ db, gateway, ingestion, adminToken, webOrigin }: Dependencies) {
  const app = Fastify({ logger: { redact: ['req.headers.authorization', 'req.headers.x-admin-token'] } });
  await app.register(cors, { origin: webOrigin });
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof z.ZodError) return reply.code(400).send({ error: 'Invalid request', details: error.flatten() });
    if (error instanceof ProviderError) return reply.code(error.code === 'INVALID_SYMBOL' ? 404 : error.code === 'RATE_LIMITED' ? 429 : 502).send({ error: error.message, code: error.code, provider: error.provider, retryable: error.retryable, retryAfterMs: error.retryAfterMs, freshness: { state: 'ERROR', stale: false, source: error.provider, retrievedAt: null } });
    app.log.error({ errorType: error instanceof Error ? error.name : 'UnknownError' }, 'Unhandled API error');
    return reply.code(500).send({ error: 'An unexpected server error occurred.' });
  });
  app.get('/health', async () => ({ status: 'ok' }));

  app.get('/api/stocks', async () => {
    const values = await db.company.findMany({ orderBy: { symbol: 'asc' }, include: { prices: { take: 2, orderBy: { date: 'desc' } }, signals: { take: 1, orderBy: { calculatedAt: 'desc' } } } });
    return jsonSafe(values.map(item => { const latest = item.prices?.[0]; const state = freshnessState(latest?.fetchedAt, DATA_FRESHNESS.latestPrice); return { ...item, dataFreshness: { prices: { state, stale: state === 'STALE', source: latest?.source ?? null, retrievedAt: latest?.fetchedAt ?? null, marketDate: latest?.date ?? null } } }; }));
  });
  app.get('/api/stocks/:symbol', async (request, reply) => {
    const symbol = symbolSchema.parse((request.params as any).symbol);
    let dataFreshness: Record<string, unknown> = {};
    let priceCoverage: unknown = null;
    if (gateway) {
      const [prices, fundamentals, earnings, filings] = await Promise.all([gateway.getPriceHistory(symbol, {}, { allowStale: true }), gateway.getFundamentals(symbol, { allowStale: true }), gateway.getEarnings(symbol, { allowStale: true }), gateway.getFilings(symbol, { allowStale: true })]);
      dataFreshness = { prices: prices.freshness, fundamentals: fundamentals.freshness, earnings: earnings.freshness, filings: filings.freshness };
      priceCoverage = prices.coverage ?? null;
      const cached = await db.company.findUnique({ where: { symbol }, include: { signals: { take: 1, orderBy: { calculatedAt: 'desc' } } } });
      const newestRetrievedAt = [prices, fundamentals, earnings].map(value => value.freshness.retrievedAt).filter(Boolean).sort().at(-1);
      if (cached && (!cached.signals[0] || (newestRetrievedAt && cached.signals[0].calculatedAt < new Date(newestRetrievedAt)))) await ingestion.calculateStoredSignal(cached.id, symbol);
    }
    const item = await db.company.findUnique({ where: { symbol }, include: { prices: { take: 30, orderBy: { date: 'desc' } }, fundamentals: { take: 1, orderBy: { asOfDate: 'desc' } }, earnings: { take: 8, orderBy: { fiscalDate: 'desc' } }, filings: { take: 12, orderBy: { filingDate: 'desc' } }, signals: { take: 1, orderBy: { calculatedAt: 'desc' } } } });
    if (!item) return reply.code(404).send({ error: 'Stock not found. Seed or sync the symbol first.' });
    return jsonSafe({ ...item, dataFreshness, priceCoverage });
  });
  app.get('/api/stocks/:symbol/prices', async request => { const symbol = symbolSchema.parse((request.params as any).symbol); const query = z.object({ startDate: z.string().date().optional(), endDate: z.string().date().optional() }).parse(request.query); return jsonSafe(gateway ? await gateway.getPriceHistory(symbol, query, { allowStale: true }) : { data: await db.priceHistory.findMany({ where: { company: { symbol } }, orderBy: { date: 'asc' }, take: 365 }), freshness: null }); });
  app.get('/api/stocks/:symbol/fundamentals', async request => { const symbol = symbolSchema.parse((request.params as any).symbol); return jsonSafe(gateway ? await gateway.getFundamentals(symbol, { allowStale: true }) : { data: await db.companyFundamentals.findMany({ where: { company: { symbol } }, orderBy: { asOfDate: 'desc' }, take: 8 }), freshness: null }); });
  app.get('/api/stocks/:symbol/earnings', async request => { const symbol = symbolSchema.parse((request.params as any).symbol); return jsonSafe(gateway ? await gateway.getEarnings(symbol, { allowStale: true }) : { data: await db.earningsEvent.findMany({ where: { company: { symbol } }, orderBy: { fiscalDate: 'desc' }, take: 20 }), freshness: null }); });
  app.get('/api/stocks/:symbol/filings', async request => { const symbol = symbolSchema.parse((request.params as any).symbol); return jsonSafe(gateway ? await gateway.getFilings(symbol, { allowStale: true }) : { data: await db.filing.findMany({ where: { company: { symbol } }, orderBy: { filingDate: 'desc' }, take: 40 }), freshness: null }); });
  app.get('/api/opportunities', async () => jsonSafe(await db.opportunitySignal.findMany({ where: { classification: { in: ['ATTRACTIVE_PULLBACK', 'WATCH'] } }, distinct: ['companyId'], orderBy: [{ companyId: 'asc' }, { calculatedAt: 'desc' }], include: { company: { include: { prices: { take: 1, orderBy: { date: 'desc' } } } } } })));
  app.get('/api/risks', async () => jsonSafe(await db.opportunitySignal.findMany({ where: { riskClassification: { in: ['HIGH_DOWNSIDE_RISK', 'ELEVATED_RISK'] } }, distinct: ['companyId'], orderBy: [{ companyId: 'asc' }, { calculatedAt: 'desc' }], include: { company: { include: { prices: { take: 1, orderBy: { date: 'desc' } } } } } })));

  const admin = async (request: any, reply: any) => { if (request.headers['x-admin-token'] !== adminToken) return reply.code(401).send({ error: 'A valid x-admin-token header is required.' }); };
  app.post('/api/admin/sync/:symbol', { preHandler: admin }, async request => { const force = (request.query as any)?.force === 'true'; return ingestion.syncSymbol(symbolSchema.parse((request.params as any).symbol), { force }); });
  app.post('/api/admin/sync/universe', { preHandler: admin }, async request => ingestion.syncSymbols(['SPY', 'QQQ', 'AAPL', 'MSFT'], { force: (request.query as any)?.force === 'true' }));
  app.get('/api/admin/sync/status', { preHandler: admin }, async () => jsonSafe(await db.syncRun.findMany({ take: 10, orderBy: { startedAt: 'desc' }, include: { attempts: { orderBy: { startedAt: 'asc' } } } })));
  app.get('/api/admin/data-quality', { preHandler: admin }, async () => {
    const [companies, priceRecords, fundamentals, earnings, filings, signals, missingFundamentals, latestPrice, latestFetch, latestRun] = await Promise.all([
      db.company.count(), db.priceHistory.count(), db.companyFundamentals.count(), db.earningsEvent.count(), db.filing.count(), db.opportunitySignal.count(), db.company.count({ where: { fundamentals: { none: {} } } }),
      db.priceHistory.findFirst({ orderBy: { date: 'desc' }, select: { date: true } }), db.priceHistory.findFirst({ orderBy: { fetchedAt: 'desc' }, select: { fetchedAt: true } }), db.syncRun.findFirst({ orderBy: { startedAt: 'desc' } })
    ]);
    return jsonSafe({ companies, priceRecords, fundamentals, earnings, filings, signals, missingFundamentals, latestMarketDate: latestPrice?.date ?? null, latestIngestionTime: latestFetch?.fetchedAt ?? null, latestRun });
  });
  return app;
}

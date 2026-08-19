import { describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { buildApp } from './app.js';

const run = process.env.RUN_DB_INTEGRATION === 'true';
describe.skipIf(!run)('PostgreSQL → service API integration', () => {
  it('enforces idempotent company/price writes and returns persisted JSON', async () => {
    const db = new PrismaClient();
    const symbol = `T${Date.now().toString().slice(-8)}`;
    try {
      const first = await db.company.upsert({ where: { symbol }, update: {}, create: { symbol, name: 'Integration Test' } });
      const second = await db.company.upsert({ where: { symbol }, update: {}, create: { symbol, name: 'Integration Test' } });
      expect(second.id).toBe(first.id);
      const marketDate = new Date('2026-01-02T00:00:00.000Z');
      const record = { open: 10, high: 11, low: 9, close: 10.5, volume: 100n };
      await db.priceHistory.upsert({ where: { companyId_date: { companyId: first.id, date: marketDate } }, update: record, create: { companyId: first.id, date: marketDate, ...record } });
      await db.priceHistory.upsert({ where: { companyId_date: { companyId: first.id, date: marketDate } }, update: record, create: { companyId: first.id, date: marketDate, ...record } });
      expect(await db.priceHistory.count({ where: { companyId: first.id } })).toBe(1);
      const app = await buildApp({ db, ingestion: {} as any, adminToken: 'integration-token-long', webOrigin: 'http://localhost:5173' });
      const response = await app.inject({ method: 'GET', url: `/api/stocks/${symbol}` });
      expect(response.statusCode).toBe(200); expect(response.json().prices).toHaveLength(1);
      await app.close();
    } finally { await db.company.deleteMany({ where: { symbol } }); await db.$disconnect(); }
  });
});

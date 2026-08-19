import { describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';

describe('API', () => {
  it('returns stocks and protects synchronization', async () => {
    const db = { company: { findMany: vi.fn().mockResolvedValue([{ symbol: 'AAPL' }]) } } as any;
    const app = await buildApp({ db, ingestion: { syncSymbol: vi.fn() } as any, adminToken: 'test-token', webOrigin: 'http://localhost:5173' });
    const list = await app.inject({ method: 'GET', url: '/api/stocks' }); expect(list.statusCode).toBe(200); expect(list.json()[0].symbol).toBe('AAPL');
    const denied = await app.inject({ method: 'POST', url: '/api/admin/sync/AAPL' }); expect(denied.statusCode).toBe(401);
    await app.close();
  });
});

import { describe, expect, it } from 'vitest';
import { freshnessText } from './components';

describe('freshness display', () => {
  it('distinguishes fresh, stale, and unavailable data', () => {
    expect(freshnessText({ state: 'FRESH', stale: false, source: 'TEST', retrievedAt: '2026-08-18T00:00:00.000Z', marketDate: '2026-08-18' })).toMatch(/^Updated /);
    expect(freshnessText({ state: 'STALE', stale: true, source: 'TEST', retrievedAt: '2026-08-18T00:00:00.000Z', marketDate: '2026-08-18' })).toMatch(/^Showing cached data from /);
    expect(freshnessText({ state: 'MISSING', stale: false, source: null, retrievedAt: null })).toBe('Data unavailable');
  });
});

export const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;

/** Initial heuristic cache lifetimes. They are operational defaults, not provider guarantees. */
export const DATA_FRESHNESS = {
  latestPrice: 30 * 60 * 1000,
  dailyPrices: 12 * HOUR_MS,
  fundamentals: 7 * DAY_MS,
  earnings: 24 * HOUR_MS,
  etfProfile: 30 * DAY_MS,
  filings: 24 * HOUR_MS,
  providerRateLimitCooldown: 15 * 60 * 1000
} as const;

export type FreshnessState = 'FRESH' | 'STALE' | 'MISSING' | 'ERROR';

export interface DataFreshness {
  state: FreshnessState;
  stale: boolean;
  source: string | null;
  retrievedAt: string | null;
  marketDate?: string | null;
  complete?: boolean;
}

export function freshnessState(retrievedAt: Date | null | undefined, ttlMs: number): FreshnessState {
  if (!retrievedAt) return 'MISSING';
  return Date.now() - retrievedAt.getTime() <= ttlMs ? 'FRESH' : 'STALE';
}

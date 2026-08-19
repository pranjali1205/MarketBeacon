# MarketBeacon — Stage 1.5

MarketBeacon is a personal research dashboard for US stocks and ETFs. It caches external data, highlights explainable pullback opportunities and downside risks, and teaches the metrics behind each signal. It does **not** trade, provide personalized advice, or predict prices.

## Stack

- React 19, TypeScript, Vite
- Fastify and Zod
- PostgreSQL/Supabase with Prisma
- Alpha Vantage market/fundamental data
- SEC public EDGAR submissions API
- Vitest

## Reproducible real-data setup

Requires Node.js 20+ and PostgreSQL (a Supabase Postgres connection string works).

1. Create a PostgreSQL or Supabase database. For Supabase, use a currently valid connection string; environments without IPv6 should use the documented pooler connection rather than the direct database host.
2. Run `npm install`, copy `.env.example` to `.env`, and configure `ALPHA_VANTAGE_API_KEY`, `DATABASE_URL`, a real identifying `SEC_USER_AGENT`, and a private `ADMIN_SYNC_TOKEN` of at least 16 characters.
3. Run `npm run db:generate` and `npm run db:migrate`.
4. Run `npm run db:seed`. Stage 1.5 seeds only `SPY`, `QQQ`, `AAPL`, and `MSFT`.
5. Start the backend with `npm run dev -w @market-beacon/api`.
6. Start the frontend with `npm run dev -w @market-beacon/web`.
7. Run `npm run sync:smoke-test`. Add `-- --force` only when intentionally bypassing freshness caches and spending provider quota.
8. Open `http://localhost:5173`.
9. Verify SPY, QQQ, AAPL, and MSFT. Use the protected quality/status endpoints below to inspect persistence.

Frontend: `http://localhost:5173`. API: `http://localhost:3001`.

Seed rows contain ticker placeholders until synchronized. They are a development fixture, not investment advice.

## Synchronization

Manual sync endpoints require the local `ADMIN_SYNC_TOKEN` in `x-admin-token`:

```bash
curl -X POST -H "x-admin-token: YOUR_TOKEN" http://localhost:3001/api/admin/sync/AAPL
curl -X POST -H "x-admin-token: YOUR_TOKEN" http://localhost:3001/api/admin/sync/universe
```

Add `?force=true` only for deliberate validation. Without it, profiles/fundamentals are cached for seven days, SEC data for one day, and prices for twelve hours. Alpha Vantage calls and symbols are sequential. Successful writes remain committed if a later dataset or symbol fails.

Local-development protection uses the `x-admin-token` header; it is not a production authentication system. Status and quality routes use the same protection:

```text
GET /api/admin/sync/status
GET /api/admin/data-quality
```

## Commands

```bash
npm run typecheck
npm run lint
npm test
npm run build
npx prisma validate --schema apps/api/prisma/schema.prisma
RUN_DB_INTEGRATION=true npm test -w @market-beacon/api
```

## API

Read endpoints: `/api/stocks`, `/api/stocks/:symbol`, and the `/prices`, `/fundamentals`, `/earnings`, `/filings` subresources; `/api/opportunities`; `/api/risks`.

Admin endpoints: `POST /api/admin/sync/:symbol`, `POST /api/admin/sync/universe`, `GET /api/admin/sync/status`, and `GET /api/admin/data-quality`.

`SyncRun` and `SyncAttempt` record attempted/succeeded/failed symbols plus provider, safe error code, retryability, and timestamps. API responses and logs never contain provider keys or database credentials.

## Data limitations

- The UI explicitly labels prices as cached end-of-day data, not real time.
- Alpha Vantage free access is heavily quota constrained, while equity sync uses multiple endpoints. Stage 1.5 deliberately limits the smoke universe to four symbols and caches fresh datasets.
- `TIME_SERIES_DAILY` does not provide adjusted close; that field remains unavailable. The adjusted daily endpoint is premium according to Alpha Vantage documentation.
- ETF profile availability depends on the Alpha Vantage plan. The adapter supports it but treats unavailable profile data as missing.
- SEC public data requires no key. This project uses only read-only submissions/company-facts APIs, sends the configured identifying User-Agent, and spaces requests. It does not use filer tokens or submission APIs.
- ROIC and debt-to-equity remain unavailable unless a provider supplies enough normalized inputs. Missing values render as “Data unavailable,” never fake zeroes.
- The current configured Supabase direct hostname did not resolve during Stage 1.5 validation. Migration, seed, database integration, persistence, and full end-to-end UI validation remain blocked until `DATABASE_URL` is replaced with a reachable direct or pooler URL.
- The configured `SEC_USER_AGENT` remained the example placeholder during validation. No SEC request was sent with a false identity; SEC real-data validation remains blocked until a real contact address is supplied.
- Real Alpha checks confirmed AAPL overview data and SPY daily OHLCV data. `OVERVIEW` did not support SPY, so ETFs now follow a separate price/profile path. The subsequent ETF-profile request was rate-limited.
- The current production bundle emits a non-blocking size warning because the charting library is included on the detail route. Route-level code splitting is a reasonable next performance refinement.
- The dependency audit reports a high-severity recursive-merge advisory in Prisma's configuration dependency with no upstream fix currently available; it is not used on untrusted application payloads here and should be updated when Prisma publishes a patched release.

The Stage 1 opportunity/risk scores are heuristic research signals, not predictions or financial advice. Their initial weights are assumptions and require historical backtesting before being relied upon.

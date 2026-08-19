# MarketBeacon architecture

## System flow

```text
Alpha Vantage ─┐
               ├─> provider adapters -> validation/normalization -> ingestion -> PostgreSQL
SEC EDGAR ─────┘                                                      |
                                                                     v
React dashboard <- Fastify read API <- cached records + deterministic scoring snapshots
```

## Frontend

`apps/web` is a React/Vite app. The dashboard answers “what should I pay attention to?” through broad-market proxies, opportunity cards, downside-risk cards, and a browser-local watchlist. The stock detail view shows cached price history, fundamentals, score components, deterministic reasons/risks, and static metric education. It never receives provider credentials or calls financial providers directly.

## Backend

`apps/api` is a Fastify service. Public routes are read-only. Manual sync routes require an `x-admin-token`; this is intentionally simple local-development protection, not production identity/authentication. Zod validates configuration and route symbols. Logs redact admin authorization data and never include the Alpha Vantage key.

## Database and provenance

Prisma models map to PostgreSQL tables for Company, PriceHistory, CompanyFundamentals, EarningsEvent, Filing, OpportunitySignal, SyncRun, and SyncAttempt. Composite unique keys make price, fundamental, earnings, and filing ingestion idempotent. External datasets carry source and retrieval timestamps separately from market/fiscal/report dates. Structured signal explanations use JSON arrays; core financial values stay typed relational columns.

## Market data and SEC

The shared `MarketDataProvider` interface owns normalized domain results. `AlphaVantageProvider` is the only code aware of Alpha Vantage response keys. `SecDataProvider` wraps public EDGAR submissions and company-facts access, supplies the configured User-Agent, spaces requests, and never invokes filing submission APIs.

## Ingestion

`IngestionService` applies dataset freshness windows, processes the four-symbol smoke universe sequentially, persists successful datasets before later calls, and records provider attempts. ETFs avoid stock-only overview/earnings assumptions. For SEC-capable companies it maps ticker → persisted CIK → submissions/company facts → filing metadata. A later scheduler can invoke the same service without changing providers or routes.

## Scoring

The engine in `apps/api/src/scoring` uses explicit rules for quality (profitability, margins, ROE/ROIC, FCF), growth (revenue/EPS growth), valuation (P/E, forward P/E, P/S), pullback (distance from 30-day high), and risk (valuation, contraction, leverage, profitability, volatility). Component scores are 0–100. Overall score uses initial weights: quality 25%, growth 20%, valuation 20%, pullback 20%, and inverse risk 15%.

Classifications intentionally use `ATTRACTIVE_PULLBACK`, `WATCH`, `NEUTRAL`, `HIGH_RISK`, or `INSUFFICIENT_DATA`; downside classifications use `HIGH_DOWNSIDE_RISK`, `ELEVATED_RISK`, `NORMAL`, or `INSUFFICIENT_DATA`. Rule-triggered strings explain every surfaced signal.

Missing components are nullable and overall scoring is withheld below a minimum data-confidence threshold. Reasons and scores are derived in the same function from the same normalized inputs. These weights and thresholds are initial heuristics, not scientifically optimal. They require historical backtesting. The signals are research aids, not predictions or financial advice.

## Future extension points

Provider interfaces allow replacement market/SEC sources. Later services such as news, filing analysis, portfolio/IBKR, alerts, or AI analysis can consume the normalized database and existing domain models. They are deliberately not scaffolded in Stage 1, avoiding empty abstractions and premature infrastructure.

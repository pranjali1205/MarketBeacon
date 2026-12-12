# MarketBeacon architecture

## System flow

```text
React dashboard -> Fastify API -> MarketDataGateway -> freshness / coverage decision
                                             |                    |
                                             | fresh/stale cache  | missing/refresh
                                             v                    v
                                      PostgreSQL cache <- normalized provider adapters
                                                                  |
                                                    Alpha Vantage / SEC EDGAR

Normalized gateway data -> existing deterministic scorer -> OpportunitySignal
```

## Frontend

`apps/web` is a React/Vite app. The dashboard answers “what should I pay attention to?” through broad-market proxies, opportunity cards, downside-risk cards, and a browser-local watchlist. The stock detail view shows cached price history, fundamentals, score components, deterministic reasons/risks, and static metric education. It never receives provider credentials or calls financial providers directly.

## Backend

`apps/api` is a Fastify service. Public routes are read-only. Manual sync routes require an `x-admin-token`; this is intentionally simple local-development protection, not production identity/authentication. Zod validates configuration and route symbols. Logs redact admin authorization data and never include the Alpha Vantage key.

## Database, cache, and provenance

Prisma models map to PostgreSQL tables for Company, PriceHistory, CompanyFundamentals, EarningsEvent, Filing, OpportunitySignal, SyncRun, and SyncAttempt. Composite unique keys make price, fundamental, earnings, and filing writes idempotent. External datasets carry source and retrieval timestamps separately from market/fiscal/report dates. Structured signal explanations use JSON arrays; core financial values stay typed relational columns.

Supabase/PostgreSQL is application state, normalized selective cache, selective historical coverage, and derived Beacon results. It is **not** intended to mirror every provider's complete dataset. Retention must follow the applicable provider license; a technically cacheable response is not automatically licensed for permanent storage.

## Market data and SEC

The shared `MarketDataProvider` interface owns normalized domain results. `AlphaVantageProvider` is the only code aware of Alpha Vantage response keys. `SecDataProvider` wraps public EDGAR submissions and company-facts access, supplies the configured User-Agent, spaces requests, and never invokes filing submission APIs.

`MarketDataGateway` is the backend-only data gateway. It exposes provider-independent latest-price, ranged-price-history, fundamentals, earnings, ETF-profile, and filing operations. It reads normalized cache rows, applies centralized freshness policies, coalesces concurrent identical requests, remembers provider rate-limit cooldowns, calls adapters only when needed, and persists normalized results. Neither React nor the scoring engine knows which provider supplied a value.

Freshness states are `FRESH`, `STALE`, `MISSING`, and `ERROR`. Fresh data returns immediately. Dashboard-friendly stale data returns immediately and revalidates in-process; refresh failure leaves the response explicitly stale. Missing data is fetched synchronously. Errors remain actionable and are never replaced with fabricated values.

Initial policies are centralized in `apps/api/src/data-freshness.ts`: latest price 30 minutes, daily history 12 hours, fundamentals 7 days, earnings and SEC filings 24 hours, ETF profile 30 days, and a 15-minute fallback provider cooldown after rate limiting. These are operational heuristics, not statements about provider publication schedules.

Existing rows provide `source` and `fetchedAt`. Price rows also provide the market session date. `DatasetCoverage` is the minimal persisted ledger for a company/dataset/provider/requested range. It records expected and available sessions, exact missing expected dates and reasons, percentage, provider-access state, and check/fetch timestamps.

The provider-independent `US_EQUITIES` trading calendar follows the [NYSE hours and calendars methodology](https://www.nyse.com/markets/hours-calendars), excluding weekends, standard observed full holidays, and known exceptional closures. These excluded dates are retained as `MARKET_NOT_OPEN`, not as price gaps. Early-close days remain expected daily sessions. Coverage states are `COMPLETE`, `PARTIAL`, and `MISSING`; they do not replace freshness states. Alpha Vantage advertises a compact maximum of 100 sessions through its adapter capability metadata. Older expected dates outside a returned compact window are persisted as `DATA_NOT_AVAILABLE_FROM_PROVIDER`, preventing repeated requests for the same impossible range. Missing dates within a provider-returned span are `DATA_NOT_RETURNED`, while unattempted dates are `DATA_NOT_REQUESTED`.

## Ingestion

`IngestionService` is now the manual orchestration and signal-snapshot layer. It calls the gateway rather than provider adapters, processes the four-symbol smoke universe sequentially, records provider attempts, and persists scoring outputs. ETFs avoid stock-only fundamentals/earnings assumptions. SEC refresh maps ticker → persisted CIK → incremental cached submissions/company facts/filing metadata.

Synchronous refresh is used when a requested dataset is missing or an explicit forced admin sync is requested. Stale-while-revalidate is used for ordinary price, fundamental, earnings, and filing reads when usable cached rows exist. Refresh promises are in-process only: a server restart can abandon them, and no background-job infrastructure is introduced at this stage.

## Scoring

The engine in `apps/api/src/scoring` uses explicit rules for quality (profitability, margins, ROE/ROIC, FCF), growth (revenue/EPS growth), valuation (P/E, forward P/E, P/S), pullback (distance from 30-day high), and risk (valuation, contraction, leverage, profitability, volatility). Component scores are 0–100. Overall score uses initial weights: quality 25%, growth 20%, valuation 20%, pullback 20%, and inverse risk 15%.

Classifications intentionally use `ATTRACTIVE_PULLBACK`, `WATCH`, `NEUTRAL`, `HIGH_RISK`, or `INSUFFICIENT_DATA`; downside classifications use `HIGH_DOWNSIDE_RISK`, `ELEVATED_RISK`, `NORMAL`, or `INSUFFICIENT_DATA`. Rule-triggered strings explain every surfaced signal.

Missing components are nullable and overall scoring is withheld below a minimum data-confidence threshold. Reasons and scores are derived in the same function from the same normalized inputs. These weights and thresholds are initial heuristics, not scientifically optimal. They require historical backtesting. The signals are research aids, not predictions or financial advice.

## Future extension points

Provider interfaces allow replacement market/SEC sources. Later services such as news, filing analysis, portfolio/IBKR, alerts, or AI analysis can consume the normalized database and existing domain models. They are deliberately not scaffolded in Stage 1, avoiding empty abstractions and premature infrastructure.

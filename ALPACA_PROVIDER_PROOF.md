# Alpaca Historical Data Provider Proof

## Executive summary

Status: **PARTIAL**. Beacon now has a provider-independent Alpaca adapter and deterministic fixture coverage, but no live Alpaca proof was executed because `ALPACA_API_KEY` and `ALPACA_API_SECRET` were not configured. No account was created, no subscription was purchased, no historical dataset was downloaded, and no Alpaca data was persisted.

Technical documentation indicates a strong fit for the four-symbol proof. Licensing remains uncertain for durable PostgreSQL/Supabase retention, backups, and continued use after account closure. A live proof and written clarification of retention rights remain gates to controlled ingestion.

## Account and feed

| Requirement | Result | Evidence |
|---|---|---|
| Official authentication | PASS | Trading API uses `APCA-API-KEY-ID` and `APCA-API-SECRET-KEY` request headers. Credentials remain server-side. |
| Current account/feed observed | PARTIAL | No credentials were available, so account entitlement and response feed were not observed. The adapter explicitly requests `iex`. |
| Basic feed | PASS (documented) | Basic is free, covers US stocks and ETFs, uses IEX, provides history since 2016, and allows 200 historical calls/minute. |
| SIP feed | PARTIAL | Available under Algo Trader Plus at the documented $99/month; it was neither requested nor purchased. |

Official sources: [Market Data API plans and authentication](https://docs.alpaca.markets/us/docs/about-market-data-api), [historical bars reference](https://docs.alpaca.markets/us/v1.4.2/reference/stockbars).

IEX is one venue rather than the consolidated SIP. That can materially change daily volume and may slightly change OHLC values. The Basic feed is suitable for an integration proof, but Beacon must not mix IEX and SIP series in one backtest and must label the feed in future coverage metadata.

## Symbols and historical depth

The controlled universe is exactly AAPL, MSFT, SPY, and QQQ. Alpaca documents US stock and ETF history since 2016, which would cover a five-year request. Actual oldest returned dates and completeness cannot be claimed without live responses.

| Symbol | Asset path | Oldest actual date | Five-year coverage |
|---|---|---:|---|
| AAPL | Stock bars | Not observed | PARTIAL |
| MSFT | Stock bars | Not observed | PARTIAL |
| SPY | ETF through stock-bars API | Not observed | PARTIAL |
| QQQ | ETF through stock-bars API | Not observed | PARTIAL |

## Data fields and normalization

The adapter maps timestamp, open, high, low, close, and volume into Beacon's canonical `HistoricalPrice`. It validates positive prices, non-negative volume, OHLC relationships, market-date conversion in `America/New_York`, ordering, and duplicate trading dates. Alpaca bars also expose trade count (`n`) and VWAP (`vw`); Beacon deliberately does not fabricate canonical fields for them.

Pagination follows `next_page_token`, with a documented page limit of 10,000 data points. Date ranges use the endpoint's inclusive `start` and `end` parameters and are computed by callers rather than hardcoding today's date.

## Raw and adjusted methodology

Alpaca's bars endpoint documents these distinct adjustment modes:

- `raw`: no adjustment.
- `split`: prices and volume adjusted for forward and reverse splits.
- `dividend`: prices adjusted for cash dividends.
- `spin-off`: prices adjusted for spin-offs.
- `all`: all supported adjustments.

The adapter exposes provider-independent `RAW`, `SPLIT`, `DIVIDEND`, and `ALL` choices. It does not call `all` a total-return series. Beacon should use `SPLIT` for price-action calculations. A defensible total-return calculation still requires verified corporate-action completeness and methodology; it is not implemented by this proof.

## Corporate actions

**PARTIAL.** The adapter normalizes historical cash dividends, forward splits, and reverse splits from Alpaca's corporate-actions API, preserving provider identity, effective/ex/payable dates, cash rate, and split ratio where returned. Pagination and fixtures are covered. Live AAPL, MSFT, and SPY actions were not observed because credentials were absent. Alpaca also warns through its broader documentation that corporate-action records can be updated; future ingestion must be version-aware and idempotent.

Official source: [corporate-actions API documentation](https://docs.alpaca.markets/us/reference/get-v1-corporate-actions).

## ETF support

**PASS (documented), PARTIAL (live).** Alpaca explicitly lists US stocks and ETFs for Basic and paid equity plans. SPY and QQQ follow the same daily-bars path and are never mapped into Beacon's stock-fundamental fields. Actual bars, volume, dividend actions, and historical depth remain unobserved.

## Coverage and data quality

The adapter output is compatible with Beacon's US-equity trading calendar and `DatasetCoverage` calculation. Fixture tests validate normalized dates and OHLCV. The live values below are intentionally not invented:

| Symbol | Expected sessions | Returned sessions | Missing sessions | Coverage | Provider access |
|---|---:|---:|---:|---:|---|
| AAPL | Not calculated | Not observed | Not calculated | Not calculated | CREDENTIALS_MISSING |
| MSFT | Not calculated | Not observed | Not calculated | Not calculated | CREDENTIALS_MISSING |
| SPY | Not calculated | Not observed | Not calculated | Not calculated | CREDENTIALS_MISSING |
| QQQ | Not calculated | Not observed | Not calculated | Not calculated | CREDENTIALS_MISSING |

Consequently, missing sessions, actual duplicates/nulls, market alignment, oldest dates, and feed-specific anomalies are not validated against real Alpaca responses.

## Rate limits and errors

**PARTIAL.** Documentation says Basic permits 200 historical requests/minute. The adapter captures `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`, and `Retry-After` when supplied, and maps errors to Beacon types:

- 429 → `RATE_LIMITED`
- 401/403 → `AUTHENTICATION_ERROR`
- 400/422 → `INVALID_REQUEST`
- network failure → `NETWORK_ERROR`
- other provider HTTP errors → `PROVIDER_ERROR`
- malformed data → `DATA_VALIDATION_ERROR`

No conservative live request was possible, so current-account headers and retry behavior were not observed.

## Gateway, cache, database, scoring, and backtesting compatibility

- **Provider abstraction: PASS.** Alpaca implements `MarketDataProvider`; provider-specific JSON remains in the adapter.
- **Gateway compatibility: PASS (automated).** The gateway now records the active provider source instead of assuming Alpha Vantage. Existing cache-hit, range, deduplication, and rate-limit tests remain provider-independent.
- **Live cache proof: PARTIAL.** No first provider request was permitted, so a real first-request/second-cache-hit sequence was not run.
- **Database behavior: PASS for safety.** Zero Alpaca records were persisted. No schema or migration changed.
- **Scoring compatibility: PASS structurally.** Normalized price data has the same canonical shape consumed by scoring. Fundamentals are not supplied by Alpaca; missing fundamentals must continue to yield insufficient-data behavior.
- **Backtester compatibility: PASS structurally.** Canonical dates/OHLCV can flow through the gateway, coverage ledger, and point-in-time checks. No performance backtest was run.

## Licensing findings

| Intended use | Finding |
|---|---|
| Personal, non-commercial use | PASS under the published personal/non-commercial clause |
| Automated authenticated API retrieval | PASS as a documented API use |
| Private application display | PARTIAL; clearly personal/private use is contemplated, but third-party data agreements may also apply |
| Derived calculations and personal backtesting | PARTIAL; consistent with personal research, but not explicitly enumerated |
| Temporary in-process caching | PARTIAL; operationally implied, not expressly defined |
| Persistent private PostgreSQL storage | LICENSING UNCERTAIN |
| Database backups containing raw data | LICENSING UNCERTAIN |
| Indefinite retention | LICENSING UNCERTAIN |
| Retention/use after account closure | LICENSING UNCERTAIN |

Alpaca's published terms define market data as Content and permit personal, non-commercial usage. They do not clearly grant durable raw-data retention, backups, or post-termination use, and additional exchange/third-party terms may apply. Therefore technical accessibility is not treated as storage permission. Official sources: [Alpaca Terms and Conditions](https://files.alpaca.markets/disclosures/library/TermsAndConditions.pdf), [current Customer Agreement](https://files.alpaca.markets/disclosures/library/AcctAppMarginAndCustAgmt.pdf).

## Known limitations and next gate

1. Configure real server-side `ALPACA_API_KEY` and `ALPACA_API_SECRET` before any live proof.
2. Run one credential-gated, in-memory proof for AAPL, MSFT, SPY, and QQQ and record actual feed, oldest dates, coverage, anomalies, corporate actions, pagination, and rate headers.
3. Obtain written confirmation covering persistent private storage, backups, indefinite retention, and post-account retention before controlled PostgreSQL ingestion.
4. Do not infer permission from silence and do not upgrade to SIP without explicit approval.

TECHNICALLY READY — LICENSING REVIEW REQUIRED

# Beacon historical data requirements

This document is the Stage 2B architecture decision record for acquiring the point-in-time data needed by Beacon's existing deterministic scorer. It proposes no scoring changes, provider integration, or database migration.

## Decision summary

Beacon needs two complementary data lanes:

1. **SEC EDGAR** remains the authoritative source for US-company filings, filing timestamps, and reported XBRL facts.
2. **A dedicated end-of-day market-data source** supplies raw and adjusted OHLCV, dividends, splits, stable security identity, ETFs, and benchmark history.

For the initial personal-project backtest, the recommended market-data candidate is **Tiingo EOD**, subject to a small Stage 2C proof of capability and confirmation that local retention fits the account terms. It exposes raw and split/dividend-adjusted OHLCV, dividend cash, split factors, ETFs, stable identifiers, and 30+ years of history. Its current free individual tier is enough to validate AAPL, MSFT, SPY, and QQQ; the published Power tier is $30/month if the universe or throughput grows. Alpha Vantage should remain available for symbol search, current overview/ETF profile, earnings cross-checks, and a fallback provider, but the free plan is not a practical historical backfill source.

Historical company ratios should be derived inside Beacon from point-in-time facts and contemporaneous prices whenever the definition is reproducible. Forward P/E is the exception: it requires historical analyst-consensus snapshots and may safely remain unavailable in the baseline.

## Existing scorer dependency audit

The following matrix reflects `calculateOpportunity` exactly as it exists. A “safe exclusion” means the existing nullable component/confidence behavior can omit the metric without substituting zero. It does not mean the omitted metric is immaterial.

| Component | Metric and exact scorer field | Security compatibility | Historical frequency | Point-in-time? | Derivation and likely source | External provider required? | Safe exclusion? |
|---|---|---|---|---|---|---|---|
| Quality | Gross margin (`grossMargin`) | Operating companies; not meaningful for an ETF fund | Each annual/quarterly filing | Yes: usable at filing/publication time, not `periodEnd` | `grossProfit / revenue`; SEC XBRL facts | SEC is sufficient for US filers | Yes; quality needs at least two available inputs |
| Quality | Operating margin (`operatingMargin`) | Stocks; not ETF-compatible | Each annual/quarterly filing | Yes | `operatingIncome / revenue`; SEC XBRL | SEC is sufficient | Yes |
| Quality | Return on equity (`roe`) | Stocks; not ETF-compatible | Each annual/quarterly filing or TTM observation | Yes | Prefer `TTM net income / average common equity`; requires equity facts and an explicit definition | SEC facts plus Beacon calculation | Yes |
| Quality | Return on invested capital (`roic`) | Stocks; not ETF-compatible | Each annual/quarterly filing or TTM observation | Yes | `NOPAT / average invested capital`; requires operating income, tax policy, debt, equity, and cash. Definition must be versioned | SEC facts plus Beacon calculation | Yes |
| Quality | Free cash flow (`freeCashFlow`) | Operating companies; not ETF-compatible | Each annual/quarterly filing | Yes | Operating cash flow minus capital expenditure under a documented tag policy | SEC facts plus Beacon calculation | Yes |
| Growth | Revenue growth (`revenueGrowth`) | Stocks; not ETF-compatible | Quarterly YoY and annual YoY | Yes for both compared periods | Comparable-period revenue growth; do not mix quarterly and annual facts | SEC facts plus Beacon calculation | Yes; growth can use EPS growth alone |
| Growth | EPS growth (`epsGrowth`) | Stocks; not ETF-compatible | Quarterly YoY and annual YoY | Yes | Comparable diluted EPS or diluted income/shares; restatements retained | SEC facts, with earnings provider as cross-check | Yes; growth can use revenue growth alone |
| Valuation | Trailing P/E (`peRatio`) | Stocks. ETF portfolio P/E has different semantics and must not enter this field | Daily or evaluation-date observation | Yes | Evaluation-date price divided by point-in-time TTM diluted EPS. Negative/zero EPS makes P/E unavailable, not zero | Price provider + SEC facts | Yes; valuation can use other inputs |
| Valuation | Forward P/E (`forwardPe`) | Stocks only under current semantics | Daily or at every consensus revision | Yes, including estimate vintage | Requires contemporaneous analyst-consensus forward EPS; cannot be reconstructed from later estimates | Dedicated estimates provider | Yes; omit for baseline rather than use current consensus historically |
| Valuation | Price-to-sales (`priceToSales`) | Stocks. ETF portfolio P/S is not equivalent | Daily or evaluation-date observation | Yes | Evaluation-date market capitalization / point-in-time TTM revenue; needs point-in-time shares outstanding | Price provider + SEC facts | Yes |
| Pullback | Distance from 30-session high (`HistoricalPrice.high`, `close`) | Stocks and ETFs | Daily; 30 prior sessions | Price-date bounded | Latest close versus maximum raw/split-adjusted high in the trailing 30 observations | Market-data provider | No for pullback; scorer requires at least five prices overall |
| Pullback | One-session price change (`HistoricalPrice.close`) | Stocks and ETFs | Daily; two sessions | Price-date bounded | Latest versus prior close | Market-data provider | Yes for overall score; explanation/price change becomes unavailable |
| Risk | High valuation (`peRatio > 50`) | Stocks only | Daily/evaluation date | Yes | Same historical P/E definition above | Price + SEC | Yes; absence must add no risk and reduce confidence |
| Risk | Negative revenue growth (`revenueGrowth < 0`) | Stocks only | Each comparable filing period | Yes | Same revenue-growth series above | SEC | Yes |
| Risk | Negative EPS growth (`epsGrowth < 0`) | Stocks only | Each comparable filing period | Yes | Same EPS-growth series above | SEC | Yes |
| Risk | Elevated debt-to-equity (`debtToEquity > 2`) | Stocks; sector-sensitive; not ETF-compatible | Each annual/quarterly filing | Yes | Point-in-time debt / common equity with an explicit debt definition | SEC facts plus Beacon calculation | Yes |
| Risk | Negative operating margin (`operatingMargin < 0`) | Stocks only | Each annual/quarterly filing | Yes | Same operating-margin series above | SEC | Yes |
| Risk | Mean absolute daily return over trailing 30 sessions (`close`) | Stocks and ETFs | Daily; 30 prior sessions | Price-date bounded | Beacon derives it from consecutive closes | Market-data provider | Yes if some prices exist, but full 30-session coverage is preferred |

Two stored fields, `priceToBook` and `pegRatio`, are not used by the current formulas. Market cap, revenue, gross profit, operating income, net income, cash, total debt, shares, and EPS support derivations but are not scored directly.

### Confidence dependency

Confidence assigns 70% to the availability of exactly ten fields—gross margin, operating margin, ROE, ROIC, free cash flow, revenue growth, EPS growth, trailing P/E, forward P/E, and price-to-sales—and 30% to up to 30 price sessions. The overall score requires confidence of at least 0.45. Consequently:

- current ETF data will normally remain `INSUFFICIENT_DATA`; ETF fund ratios must not be placed into stock fields merely to cross the threshold;
- excluding forward P/E costs 7 percentage points of confidence but does not prevent a well-covered stock from scoring;
- missing fundamentals add no risk points, so confidence and classification must always accompany risk output.

## Minimum viable historical dataset

### Baseline target

The minimum credible baseline is three complete years of daily raw and adjusted OHLCV for AAPL, MSFT, SPY, and QQQ, with five years preferred. For stocks, obtain at least 12 quarterly periods and three annual periods whose public-availability dates fall within that range. Five years means roughly 20 quarterly and five annual periods. Obtain historical earnings announcements for the same periods and all relevant splits/dividends.

The first evaluation date also needs a **30-trading-session warm-up**. The requested end date needs a **60-trading-session forward buffer** to calculate all outcomes. These buffers are ingestion requirements and are outside the reported evaluation range.

| Outcome | Minimum price coverage around an evaluation | Complete result requirement |
|---|---|---|
| 5D | 30 sessions through evaluation plus 5 future sessions | Asset and SPY both have the entry date and fifth later trading observation |
| 20D | 30 sessions through evaluation plus 20 future sessions | Asset and SPY both have the entry date and twentieth later observation |
| 60D | 30 sessions through evaluation plus 60 future sessions | Asset and SPY both have the entry date and sixtieth later observation |

The forward horizon counts calendar-expected US equity sessions, not arbitrary observed rows or calendar days. Stage 2C.5 implements a deterministic NYSE-style calendar and rejects any evaluation whose 30-session warm-up, evaluation session, or 60-session forward window is non-contiguous for either the security or SPY.

### Implemented price-coverage ledger

`DatasetCoverage` now records a requested price range by company, dataset, provider, and market. It stores expected/available counts, exact missing expected sessions with reasons, coverage percentage, provider-access state, and check/fetch timestamps. `COMPLETE` means every expected session exists; `PARTIAL` means some exist; `MISSING` means none exist. Weekends, full market holidays, and exceptional closures are excluded before comparison. Early closes remain expected sessions.

Missing reasons distinguish `DATA_NOT_REQUESTED`, `DATA_NOT_RETURNED`, and `DATA_NOT_AVAILABLE_FROM_PROVIDER`; excluded weekends and full holidays are explicitly `MARKET_NOT_OPEN`. Provider access independently records successful, unattempted, rate-limited, or unavailable refreshes. Fundamental availability remains a separate future model using `AVAILABLE`, `NOT_AVAILABLE`, `NOT_YET_PUBLISHED`, and `PROVIDER_LIMITATION`; daily-session coverage must not be reused for fiscal periods.

### Dataset by purpose

| Dataset | Minimum | Preferred | Why |
|---|---|---|---|
| Prices | 3 years daily plus warm-up/forward buffers | 5 years | Pullback, volatility, entry/exit, drawdown, benchmark |
| Benchmark | Same dates and basis as every evaluated asset | 5 years SPY | Relative returns and baseline |
| Corporate actions | Complete across the price range | Full source history | Prevent artificial split returns; calculate total return |
| Statements/facts | 12 quarterly + 3 annual periods, with filed/available dates | 20 quarterly + 5 annual | Margins, growth, FCF, ROE, ROIC, leverage, TTM valuation |
| Earnings | 12 quarterly events with announcement dates | 20 quarters plus revisions | EPS growth, data-quality checks, later risk research |
| Shares outstanding | Every reported change, point-in-time | Quarterly plus event updates | Historical market cap and P/S |
| Valuation observations | Derive trailing P/E and P/S on evaluation dates | Daily materialized observations | Reproducible historical valuation |
| Forward estimates | None for initial baseline | Consensus snapshots at each revision | Forward P/E; never backfill current estimates |

## Source classification and calculation policy

### Authoritative

- SEC submissions and filing documents establish what a US issuer filed and when it became public.
- SEC Company Facts/XBRL supplies issuer-reported facts and their accession/form/time context. SEC APIs require no authentication and are updated as filings disseminate, but tag inconsistency and amendments still require normalization.
- Official fund documents are authoritative for ETF objectives, fees, and holdings dates when those become relevant; issuer-company fundamentals do not apply to SPY or QQQ.

### Market data

A licensed market-data provider supplies daily raw/adjusted OHLCV, security identity, splits, dividends, and ETF coverage. Provider-adjusted values are convenient, but Beacon must also retain raw observations and discrete corporate actions so the return basis is auditable.

### Derived by Beacon

Beacon should calculate revenue/EPS growth, margins, FCF, ROE, ROIC, debt-to-equity, trailing P/E, P/S, drawdown, moving statistics, volatility, and total/relative returns. Every derived value should carry `calculationVersion`, source fact identities, price basis, and `calculatedAt`. Provider-computed ratios may be retained for reconciliation, not treated as the canonical historical value.

Forward P/E cannot be safely derived without historical estimate vintages. Until such a licensed source is selected, it remains null.

## Alpha Vantage audit

The API can technically cover much of Beacon's data model, but the present adapter and free entitlement cannot deliver the required backfill:

- `TIME_SERIES_DAILY` covers 20+ years, but `outputsize=full` is premium; free `compact` returns 100 observations. Beacon currently requests `compact` and stores no adjusted close.
- `TIME_SERIES_DAILY_ADJUSTED` is premium and returns raw OHLCV, adjusted close, dividends, and split events for 20+ years.
- `EARNINGS` exposes annual and quarterly earnings history, including reported date, reported/estimated EPS, and surprise.
- income statement, balance sheet, and cash-flow endpoints expose annual and quarterly normalized reports; Beacon currently normalizes only `annualReports`, discarding quarterly reports.
- `OVERVIEW` provides current snapshot ratios. It is not a historical valuation time series and must not be carried backward.
- ETF Profile supplies current ETF metadata/holdings, not point-in-time portfolio fundamentals.
- the published standard limit is 25 requests/day. A single stock currently requires overview, prices, earnings, three statement calls, and SEC requests; even the four-symbol smoke universe can consume most or all daily Alpha capacity. Premium removes the daily cap but retains plan-specific per-minute limits.

Conclusion: Alpha Vantage remains useful as a current-data/fallback provider. It is not realistic as Beacon's sole historical source on the free plan. A paid Alpha plan could backfill full adjusted history, but historical valuation still needs derivation and SEC remains preferable for filing availability.

## Provider strategies

Information below was verified from providers' official documentation/pricing on 2026-08-19. Pricing and licensing can change; re-check before subscribing. “Local storage” means internal use should be confirmed against the account terms—it does not imply redistribution rights.

| Provider | Free/limits | Historical depth and adjustments | Fundamentals/earnings/valuation | ETFs/actions | Usage and fit |
|---|---|---|---|---|---|
| Alpha Vantage | 25 requests/day; premium has no daily cap | Raw daily 20+ years, but full output is premium; adjusted daily is premium and includes split/dividend events | Historical earnings and annual/quarterly statements; overview ratios are current snapshots | ETF profile; adjusted endpoint/actions available | Existing adapter lowers integration cost, but free throughput and premium-only full/adjusted history make broad backfills impractical |
| SEC EDGAR | Free, no token; fair-access guideline no more than 10 requests/sec | No OHLCV or adjusted prices | Authoritative submissions and XBRL facts with filings; no analyst estimates | Company/filer data, not ETF market history | Essential primary source; bulk archives are preferable for a larger universe; local normalized facts retain filing provenance |
| Tiingo EOD | Individual Starter $0: 500 unique symbols/month, 50 requests/hour, 1,000/day, 1 GB/month; Power $30/month: 10,000/hour, 100,000/day, 40 GB | 30+ years advertised; raw and CRSP-style split/dividend-adjusted OHLCV; `divCash` and `splitFactor` in EOD rows | Fundamentals are a separate add-on; free evaluation covers limited names; daily historical ratios exist with add-on | Broad stock/ETF/mutual-fund coverage; EOD includes corporate-action fields | Best fit for Beacon's personal EOD price lane. Published license is internal use only—do not redistribute provider data |
| Massive | Basic $0: 5 calls/minute, 2 years; Starter $29/month: unlimited calls, 5 years; Developer $79/month: 10 years; Advanced $199/month: 20+ years | REST aggregates split-adjusted by default, not dividend-adjusted; raw available. Flat files are unadjusted | Financials/ratios date to 2009 but are a $29/month add-on or included with Advanced; daily ratios exist | US stocks and ETFs; splits and dividends endpoints | Strong US-market bulk/coverage choice. Starter meets 5-year price target, but Beacon must calculate dividend total return; individual-use terms apply |
| Financial Modeling Prep | Pricing/endpoint entitlements vary by personal plan; bandwidth caps include 500 MB free, 20 GB Starter, 50 GB Premium | Advertises up to 30+ years depending on tier; EOD and corporate-action endpoints | Broad statements, growth, ratios, market cap, earnings, as-reported filings | ETF quotes/data and dividends/splits | Convenient all-in-one option, but display/redistribution requires a specific agreement and plan entitlements must be confirmed. Using precomputed ratios alone would weaken point-in-time auditability |

Official references: [Alpha Vantage documentation](https://www.alphavantage.co/documentation/), [Alpha Vantage limits](https://www.alphavantage.co/support/), [SEC EDGAR APIs](https://www.sec.gov/search-filings/edgar-application-programming-interfaces), [SEC developer/fair access guidance](https://www.sec.gov/about/developer-resources), [Tiingo EOD documentation](https://www.tiingo.com/documentation/end-of-day), [Tiingo pricing](https://www.tiingo.com/about/pricing), [Tiingo fundamentals](https://www.tiingo.com/documentation/fundamentals), [Massive pricing](https://massive.com/pricing?product=stocks), [Massive adjustment policy](https://massive.com/knowledge-base/article/is-massives-stock-data-adjusted-for-splits-or-dividends), and [FMP pricing/entitlements](https://site.financialmodelingprep.com/developer/docs/pricing).

### Recommended strategy

Use **SEC + Tiingo EOD + Beacon-derived metrics** for the baseline. This maximizes auditability and covers both stocks and ETFs cheaply. Continue Alpha Vantage for existing Stage 1 current profile/search/ETF profile behavior and as a reconciliation/fallback source, but do not make backtests depend on its free quota. Do not purchase the Tiingo fundamentals add-on initially: first determine whether normalized SEC facts can supply the existing scorer for the chosen US issuers.

Expected coverage after Stage 2C is at least five years for AAPL, MSFT, SPY, QQQ, and SPY benchmark, with 30+ years technically available from Tiingo EOD. The ongoing price-lane cost can be **$0/month** for the initial four symbols within the published Starter limits or **$30/month** for Power as the universe expands. SEC is free. Alpha can remain at $0. A future fundamentals/estimates add-on is unpriced publicly and is not required for the baseline. These estimates exclude Supabase hosting and any future redistribution license.

## Historical ingestion architecture

```text
Provider adapters (Tiingo / SEC / Alpha fallback)
                    |
                    v
Immutable raw payload metadata + checksum
                    |
                    v
Schema validation and provider normalization
                    |
                    v
Canonical prices / actions / facts / earnings
                    |
                    v
Coverage computation and gap detection
                    |
                    v
Versioned derived metrics
                    |
                    v
Point-in-time dataset -> existing scorer -> backtester
```

The pipeline should:

- create one resumable job per provider, security, dataset, and requested date range;
- page or chunk historical ranges, committing each successful chunk independently;
- upsert on provider-stable identities and preserve source versions rather than overwriting restatements;
- use provider-specific concurrency/rate budgets, `Retry-After` where supplied, bounded exponential backoff for retryable failures, and no retry for authentication/validation failures;
- isolate provider failure so SEC success is retained when market data fails and vice versa;
- fetch incrementally from the last complete date with a small correction overlap;
- retain raw response metadata (`provider`, endpoint, request range, retrieved time, checksum, schema version) without storing secrets;
- recompute coverage after each chunk and derive metrics only over complete canonical inputs;
- make repeat execution idempotent and expose job/cursor/failure state through the existing sync-status approach.

Raw provider payload retention must follow the selected provider's contract. If raw redistribution/long-term retention is restricted, retain only licensed normalized observations plus checksums and request provenance.

## Coverage tracking design

Add a `DatasetCoverage` record keyed by security, dataset type, provider, frequency, and adjustment basis:

```text
id
companyId / securityId
datasetType                 PRICE, CORPORATE_ACTION, FUNDAMENTAL, EARNINGS, BENCHMARK
provider
frequency                   DAILY, QUARTERLY, ANNUAL, EVENT
adjustmentBasis             RAW, SPLIT_ADJUSTED, TOTAL_RETURN, NOT_APPLICABLE
coverageStart
coverageEnd
latestCompleteThrough
expectedObservationCount
actualObservationCount
completenessStatus          COMPLETE, PARTIAL, STALE, UNKNOWN
lastSuccessfulSyncAt
lastAttemptAt
validationVersion
```

For the initial four-symbol proof, non-contiguous gaps are retained as typed date/reason entries in `DatasetCoverage.missingSessions`; this deliberately avoids a second gap table. If the universe or gap history becomes large, normalize those entries into a child table with detection/resolution history. Listing dates, symbol-specific suspensions, and venue-specific calendars remain future extensions. Fundamental coverage is a set of expected fiscal periods, forms, and available dates—not a continuous calendar interval.

The point-in-time loader should require a coverage policy per run, for example: 30/30 price observations present, corporate actions complete through the outcome horizon, at least two quality inputs, and documented point-in-time facts. It can reject a row or lower data completeness, but it must not fill gaps with current values.

## Proposed point-in-time schema

Do not migrate the current `CompanyFundamentals` table in place until Stage 2C validates source payloads. The precise target is a period/header plus fact model:

### `FundamentalPeriod`

```text
id
companyId
periodStart
periodEnd
fiscalYear
fiscalQuarter
periodType                  QUARTERLY, ANNUAL, TTM
formType
filedAt
availableAt                 earliest time Beacon permits use
sourcePublishedAt           provider/SEC publication time when supplied
source
sourceRecordId              provider stable ID or SEC accession
accessionNumber             nullable foreign key to Filing
amendmentNumber / version
ingestedAt
supersededAt                nullable; preserves restatements
```

Unique source identity: `(companyId, source, sourceRecordId, version)`. Add an index on `(companyId, availableAt, periodEnd)`. `availableAt` is never inferred from `periodEnd`; for SEC it is the filing acceptance timestamp when available, otherwise filing date under a documented conservative convention.

### `FundamentalFact`

```text
id
fundamentalPeriodId
metricKey                   canonical Beacon metric/tag
sourceTaxonomy
sourceTag
value
unit
currency
scale
contextId / sourceFactId
```

Unique fact identity should retain distinct XBRL contexts. A normalization policy selects the canonical fact at query time and records the chosen fact IDs in derived metrics.

### `MarketMetricObservation`

Use a separate table for time-varying valuations and derived observations:

```text
companyId
metricKey                   TRAILING_PE, PRICE_TO_SALES, ...
observedAt                  market/effective date
availableAt
value
source                      BEACON_DERIVED or provider
calculationVersion
inputProvenance
createdAt
```

This prevents current `OVERVIEW` values from masquerading as fiscal-period fundamentals. Historical consensus estimates, if later licensed, need their own estimate-vintage model with `estimateForPeriodEnd`, `observedAt`, `availableAt`, analyst count, and source identity.

### Other proposed changes

- Extend prices to store raw OHLCV and a complete adjusted OHLCV basis, not only `adjustedClose`; identify exchange, currency, provider, and adjustment methodology/version.
- Add `CorporateAction` with stable source identity, type, declaration/ex/record/pay dates, cash amount/currency, split numerator/denominator, and revision timestamps.
- Strengthen earnings uniqueness with source event identity and preserve estimate revisions.
- Introduce a stable `Security`/listing identity eventually (provider ID, FIGI or equivalent) so ticker changes do not split history; keep `Company` as issuer identity.
- Keep backtest JSON output for now. Persist `BacktestRun`/`BacktestResult` only after the ingestion contract is proven.

## Adjusted-price policy

- **Store:** raw OHLCV, adjusted OHLCV, dividends, and splits separately with their provider/methodology. Never overwrite raw data.
- **Backtest outcomes:** use one explicitly versioned **total-return adjusted** close series for both asset and SPY. This accounts for splits and cash distributions. Entry, exit, benchmark, and drawdown must use the same basis.
- **Opportunity pullback/volatility:** use split-adjusted, price-return OHLCV where available so a split is not interpreted as a crash, while cash dividends do not create fictitious pre-event tradable prices. If only a total-return series exists, label the policy and validate its behavioral impact before switching the live scorer.
- **Charts:** show raw/as-traded prices by default with split/dividend markers; optionally offer a clearly labeled adjusted view.
- **Corporate actions:** a consolidation/reverse split is represented as a split ratio. Other actions and ticker changes remain explicit events. Never infer an action solely from a price jump.

The current Stage 2A outcome code uses `close`; Stage 2C must introduce an explicit price-basis selection before any performance claim. This is a data-contract change, not a scoring-formula change.

## Stage 2B acceptance criteria

This design/audit stage is complete when this document has been reviewed and the provider proof is authorized. Data acquisition itself belongs to Stage 2C. Beacon is ready for calibration only after:

- a historical market-data provider and licensed retention policy are confirmed;
- the initial universe has at least three complete years, preferably five, of raw and adjusted daily prices;
- dividends, splits, consolidations, and price-adjustment methodology are stored and validated;
- AAPL/MSFT have point-in-time SEC facts covering sufficient annual/quarterly periods;
- historical earnings and announcement dates are present;
- SPY benchmark history uses the same total-return basis as outcomes;
- coverage records prove warm-up, evaluation, and forward-horizon completeness;
- ingestion is reproducible, resumable, incremental, idempotent, and rate-limit aware;
- historical valuations are derived from only then-available facts/prices, and forward P/E is null unless historical estimate vintages exist;
- point-in-time tests demonstrate no known look-ahead path.

## Exact next implementation stage

**Stage 2C — Historical Provider Proof and Initial-Universe Ingestion** should:

1. validate Tiingo EOD responses and account retention terms without changing the scorer;
2. add provider-neutral full-range price/corporate-action interfaces;
3. implement the coverage/job/checkpoint records and canonical price/action schema;
4. ingest five years plus warm-up/forward buffers for AAPL, MSFT, SPY, and QQQ;
5. implement SEC period/fact provenance and populate AAPL/MSFT point-in-time fundamentals;
6. derive versioned margins, growth, FCF, ROE, ROIC, leverage, trailing P/E, and P/S;
7. update the backtester to select an explicit total-return outcome basis and report coverage failures;
8. run the unchanged scorer to produce the first valid baseline.

Only after Stage 2C data-integrity and look-ahead tests pass should Beacon begin a separate calibration stage. Historical performance will not guarantee future results.

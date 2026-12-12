# Beacon historical backtesting

Stage 2A establishes a deterministic, point-in-time backtesting contract for the existing Stage 1.5 scorer. It does not tune weights or thresholds and does not make investment recommendations.

## Evaluation contract

An evaluation date is the date of a completed market session for the evaluated symbol. The input snapshot contains only prices with `marketDate <= evaluationDate` and the latest fundamental record whose public availability date is on or before the evaluation date. The existing `calculateOpportunity` function produces the component scores, confidence, reasons, risks, and classifications; the backtester does not reproduce scoring formulas.

For the 5-, 20-, and 60-trading-session horizons, entry is the evaluation-date close and exit is the close on the Nth **calendar-expected US equity session** after entry. Outcomes include absolute return, SPY return between matching dates, asset-minus-SPY return, peak-to-trough maximum drawdown including the entry, positive-return status, and benchmark-underperformance status. Array position alone is never treated as proof of contiguous trading sessions.

Every evaluation requires exactly 30 expected sessions through the evaluation date plus 60 expected sessions afterward for both the security and SPY. If any expected session is absent, the evaluation is recorded in the availability report as `INCOMPLETE_DATA`; no score or outcome is calculated for it.

## Point-in-time and look-ahead rules

- **Prices:** usable after their market date. `fetchedAt` describes retrieval, not the trading session. No price after the evaluation date enters scoring.
- **SEC fundamentals:** usable from the earliest matching filing date, never merely from fiscal period end. The loader matches a fundamental `asOfDate` to a 10-K, 10-Q, 20-F, or 40-F `reportDate` and uses `filingDate` as availability.
- **Fundamental fallback:** when no matching filing exists, availability is conservatively set to `fetchedAt`. This avoids look-ahead but can exclude data that was actually public earlier.
- **Alpha fundamentals:** `fetchedAt` is the earliest defensible availability date. Snapshot valuation fields such as P/E and forward P/E are removed from historical scoring because the current schema lacks their historical effective date.
- **Earnings:** future ingestion should use `reportedDate` as availability. Fiscal date alone is never sufficient. Earnings are not yet an input to the existing scoring function.
- **Filings:** usable from `filingDate`; `reportDate` is the represented period, not public availability.
- **Signals:** stored `OpportunitySignal.calculatedAt` rows are live snapshots. They are not used to reconstruct prior signals.

## Trading calendar and missing data

`trading-calendar.ts` implements the provider-independent `US_EQUITIES` calendar from the [NYSE hours and calendars methodology](https://www.nyse.com/markets/hours-calendars): weekends, observed New Year/Independence/Christmas holidays, MLK Day, Washington's Birthday, Good Friday, Memorial Day, Juneteenth (from 2022), Labor Day, Thanksgiving, and a bounded set of exceptional full closures. Early-close rules cover the day after Thanksgiving, applicable Christmas Eve sessions, and the session before the observed Independence Day closure. Early closes remain expected daily OHLCV sessions.

`DatasetCoverage` persists requested range, provider, expected/available counts, missing session details, excluded `MARKET_NOT_OPEN` dates, coverage percentage, provider-access state, and check/fetch times. Status is `COMPLETE`, `PARTIAL`, or `MISSING`. Missing reasons are `DATA_NOT_REQUESTED`, `DATA_NOT_RETURNED`, or `DATA_NOT_AVAILABLE_FROM_PROVIDER`; weekends and holidays never enter the missing list.

Freshness and coverage are independent. A result may be fresh+partial, stale+complete, or stale+partial. Provider outages and rate limits are access states, not holidays and not proof that a session is unavailable from the provider.

No current values are carried backward, no financial periods are interpolated, and no provider data is fabricated. Evaluation rows with inadequate inputs remain `INSUFFICIENT_DATA`. Coverage statistics are produced before performance summaries:

- expected and available market sessions in range;
- missing sessions and coverage percentage;
- evaluations rejected as `INCOMPLETE_DATA`, including exact missing dates and reasons;
- eligible dates with a contiguous 30-session warm-up and 60-session outcome window;
- dates with sufficient price history;
- dates with a point-in-time fundamental;
- dates producing a non-insufficient score;
- dates with complete 60-session asset and benchmark outcomes.

## Benchmarks and baselines

SPY is the initial benchmark for US equities. Each result contains benchmark and relative returns, and the report includes SPY buy-and-hold return/drawdown over the selected range. A deterministic every-tenth-eligible-date sample provides a reproducible non-signal baseline. This is not statistically random and is deliberately labeled as such. Sector, factor, or asset-class benchmarks may eventually be preferable for ETFs such as QQQ.

Summaries are grouped by classification and include sample count, average and median 20D return, win rate, average benchmark-relative return, and worst maximum drawdown. No statistical significance is claimed.

## Running

```bash
npm run backtest
npm run backtest -- --symbols AAPL,MSFT --start 2024-01-01 --end 2026-01-01
npm run backtest -- --symbols SPY,QQQ --start 2026-03-01 --end 2026-08-18 --output backtest-results-etfs.json
```

The command prints a human-readable coverage summary and writes a mode-`0600` JSON report. `backtest-results*.json` is gitignored. Calendar-contiguous output is versioned as `stage-2c5-v2`; this changes eligibility methodology, not scoring formulas.

## Current schema audit and proposed changes

Stage 2C.5 adds only `DatasetCoverage`; the remaining point-in-time proposals still require review before persistent large-scale backtests:

The Stage 2B dependency audit, provider comparison, coverage model, adjusted-price policy, and exact point-in-time schema proposal are specified in [DATA_REQUIREMENTS.md](DATA_REQUIREMENTS.md). That document supersedes the abbreviated list below where it is more specific; no migration has been applied.

1. Add explicit `periodEnd`, `availableAt`, `sourcePublishedAt`, and optional `sourceRecordId` to fundamentals. Do not infer availability during every run.
2. Change fundamental uniqueness to include company, period end, period type, and source. The current company/date key cannot retain annual and quarterly or SEC and provider versions for the same date.
3. Preserve restatement/version history instead of overwriting a period, with `supersededAt` or a source filing/accession link.
4. Link SEC-derived fundamentals directly to their filing/accession number.
5. Store point-in-time valuation observations separately with an observation/effective date. Current overview ratios are not historical.
6. Strengthen earnings identity beyond company/fiscal date where multiple announcements or revisions exist.
7. After reviewing the export contract, optionally add `BacktestRun` and `BacktestResult` tables containing version, configuration, scores, outcomes, completeness, and provenance. JSON is sufficient for this foundation.

## Known limitations

- Current AAPL/MSFT price and earnings history is absent because of provider quota.
- Current SPY/QQQ history contains only 100 sessions and no fundamentals, so it cannot yield sufficient-data Beacon signals.
- Adjusted close is unavailable, so returns do not account for dividends or splits. This is especially material for ETF comparisons.
- The calendar is deliberately scoped to US equities. Exchange-specific suspensions and newly announced extraordinary closures require a calendar update; a provider gap is never reclassified as a holiday automatically.
- The every-tenth-date baseline is deterministic coverage, not a statistically sampled control.
- Historical results do not guarantee future performance.

## Historical data acquisition status

Stage 2B recommends SEC EDGAR as the authoritative company-fact source and Tiingo EOD as the candidate historical price/corporate-action source, subject to a Stage 2C payload and license-retention proof. Alpha Vantage remains useful for current data and fallback reconciliation, but its free entitlement cannot provide Beacon's required full adjusted history. No new provider has been integrated, and the backtester must continue to report insufficient data until coverage requirements in `DATA_REQUIREMENTS.md` are satisfied.

# Beacon Stage 2C.2 — alternative historical-data provider feasibility

Research date: 2026-08-20.

This is a research and architecture record, not legal advice. No provider API was called, no dataset was downloaded, and no Beacon code, schema, dependency, provider interface, environment configuration, scoring rule, backtester, or frontend was changed.

## 1. Executive summary

Neither new candidate currently passes Beacon's hard requirement: **retrieve five years now, keep the source observations in private PostgreSQL/Supabase indefinitely, retain backups, and continue using them after provider access or a subscription ends**.

- **Alpaca is the strongest technical candidate.** Its free Basic plan documents US stocks and ETFs, history since 2016, 200 historical calls/minute, IEX data, adjusted bars, and a corporate-actions endpoint. It can cover AAPL, MSFT, SPY, and QQQ with ample depth. However, IEX is only one exchange (Alpaca describes it as about 2.5% of market volume), so its OHLCV is not a consolidated US-market record. More importantly, Alpaca's public terms permit personal/non-commercial use but do not expressly authorize database replication, backups, indefinite retention, or continued use after termination. The terms also restrict copying Content to another computer/server for publication or distribution. A private database is not clearly addressed. Result: **LICENSING UNCERTAIN** pending written permission.
- **Market Data (marketdata.app) is technically capable only on a paid plan for the target depth.** Free Forever supplies one year, not the required three-to-five years. Starter supplies five years at $12/month with an annual commitment or $30 month-to-month, 10,000 daily credits, daily OHLCV for stocks/ETFs, and CRSP-method split and cash-dividend adjustments. Its terms expressly require deletion of all downloaded data and cessation of use when the subscription ends. Result: **FAIL** for durable, subscription-independent storage on both free and paid self-service plans.
- **Alpha Vantage should remain Beacon's current/supplemental provider** for company overview, statements, earnings, symbol search, and ETF profile. Its free daily-price output is only 100 observations and full/adjusted history is premium, so it remains a poor bulk historical source. Its persistent-retention rights also remain unclear.

No additional provider was added: the preceding Stage 2C evaluation already covered the plausible free alternatives, and none was materially better on both current five-year coverage and durable-storage rights. Stooq remains under a separate permission request.

**Decision: do not implement either adapter yet. Ask Alpaca for written permission covering Beacon's exact storage and retention model. Do not use marketdata.app as the permanent archive unless Beacon accepts deletion when the subscription ends or obtains a written amendment.**

## 2. Decision matrix

Status meanings:

- `PASS`: official documentation or terms clearly satisfy the requirement.
- `PARTIAL`: technically useful, but materially incomplete for Beacon.
- `FAIL`: official limits or terms conflict with the requirement.
- `LICENSING UNCERTAIN`: official terms do not clearly grant the required right.
- `NOT AVAILABLE`: the product does not expose the capability found in current official documentation.

| Requirement | Alpha Vantage | Alpaca | Market Data | Other |
|---|---|---|---|---|
| Personal/non-commercial use | PASS | PASS | PASS | Stooq: LICENSING UNCERTAIN for this exact automated workflow |
| Automated API retrieval | PASS | PASS | PASS | Stooq: LICENSING UNCERTAIN |
| Private PostgreSQL/Supabase source-data storage | LICENSING UNCERTAIN | LICENSING UNCERTAIN | PARTIAL during subscription; FAIL as perpetual archive | Stooq: LICENSING UNCERTAIN |
| Indefinite retention | LICENSING UNCERTAIN | LICENSING UNCERTAIN | FAIL | Stooq: LICENSING UNCERTAIN |
| Backups containing raw downloaded data | LICENSING UNCERTAIN | LICENSING UNCERTAIN | FAIL after termination; not expressly separated during term | Stooq: LICENSING UNCERTAIN |
| Personal backtesting | PASS | PASS | PASS during subscription | Stooq: LICENSING UNCERTAIN for automation/retention |
| Store derived metrics/results | LICENSING UNCERTAIN | LICENSING UNCERTAIN | PARTIAL: bona fide analyses may survive, raw data may not | Stooq: LICENSING UNCERTAIN |
| Private application display | LICENSING UNCERTAIN | PARTIAL: personal use is allowed; server-copy terms remain unclear | PASS for the subscriber during term; public/shared display is restricted | Stooq: LICENSING UNCERTAIN |
| Continue using source data after account/subscription ends | LICENSING UNCERTAIN | LICENSING UNCERTAIN | FAIL | Stooq: LICENSING UNCERTAIN |
| No deletion after cancellation | LICENSING UNCERTAIN | LICENSING UNCERTAIN | FAIL | Stooq: LICENSING UNCERTAIN |
| Attribution-free private use | LICENSING UNCERTAIN | LICENSING UNCERTAIN | LICENSING UNCERTAIN | Stooq: LICENSING UNCERTAIN |
| 3+ years daily history on free plan | FAIL | PASS | FAIL | Stooq: technically PASS, license unresolved |
| 5+ years daily history on free plan | FAIL | PASS | FAIL | Stooq: technically PASS, license unresolved |
| Raw daily OHLCV | PASS technically; full history premium | PASS | PASS | — |
| Split-adjusted prices | PARTIAL: adjusted endpoint is premium and combines actions | PASS | PASS | — |
| Dividend-adjusted / total-return-like prices | PARTIAL: premium adjusted close | PASS via `dividend`/`all`, but methodology is not fully specified | PASS via CRSP cash-dividend adjustment | — |
| Separate historical dividends and splits | PASS technically on premium adjusted data | PASS via corporate-actions API | PARTIAL: adjustment controls are documented; a canonical standalone split/dividend history was not established | — |
| US stocks and ETFs | PASS | PASS | PASS | — |
| AAPL, MSFT, SPY, QQQ target | PASS | PASS by documented asset class and date coverage; not API-tested | PASS by stocks/ETF endpoint and plan window; not API-tested | — |
| Free request volume for four-symbol proof | PARTIAL: 25/day but insufficient history | PASS: 200/minute | PASS for calls, FAIL for depth (one year) | — |
| Long-term full-market data quality | PARTIAL | PARTIAL on free IEX; PASS technically on paid SIP | PARTIAL pending independent validation | — |

## 3. Licensing analysis

### 3.1 Alpaca

Alpaca's published Terms and Conditions cover the website, API, and market-data Content. They allow personal and non-commercial use. Making Content available to others through a user application requires advance notice, but Beacon is private and single-user, so that external-display rule is not the immediate blocker.

The blocker is what the terms do **not** say. They do not affirmatively grant:

1. copying historical Content into PostgreSQL/Supabase;
2. retaining those raw observations indefinitely;
3. keeping database backups containing Content;
4. keeping or using raw Content after account closure or plan cancellation;
5. an explicit license for persisted derived metrics and backtest results after termination.

The terms also say Content may not be copied/reproduced or transmitted to another computer or server for publication, distribution, or commercial enterprise without consent. That does not plainly prohibit a private database, but it also does not authorize it. Termination provisions discuss loss of access but give no retained-data rule. Because exchange and third-party content is involved, silence cannot be treated as permission.

Therefore, for Alpaca:

| Licensing question | Finding |
|---|---|
| Personal use | PASS: personal/non-commercial use is expressly contemplated |
| Automated retrieval | PASS: API use is the product's documented purpose |
| Persistent private storage | LICENSING UNCERTAIN |
| Indefinite retention/backups | LICENSING UNCERTAIN |
| Personal backtesting | PASS as a use of the historical API, subject to the data license |
| Derived metrics/backtest results | LICENSING UNCERTAIN for retention after access ends |
| Private display | PARTIAL; single-user use fits the personal purpose, but replicated server storage is unclear |
| Post-cancellation use/deletion | LICENSING UNCERTAIN; no explicit grant or deletion rule found |
| Attribution | LICENSING UNCERTAIN; no general attribution waiver was found |
| Polling | 200 historical calls/minute on Basic; excessive infrastructure strain can trigger suspension |
| Free versus paid rights | Paid improves feed/rate limits, but the public terms reviewed do not clearly add perpetual-storage rights |

Alpaca's terms also state that the Content and Service are intended for US residents. Account eligibility and the applicable regional agreement must be confirmed before relying on the service; Beacon should not assume a US agreement applies to a non-US account.

Official sources: [Alpaca Terms and Conditions](https://files.alpaca.markets/disclosures/library/TermsAndConditions.pdf), [Market Data plans](https://docs.alpaca.markets/us/docs/about-market-data-api), [Historical stock data/feed definitions](https://docs.alpaca.markets/us/docs/historical-stock-data-1), [historical bars reference](https://docs.alpaca.markets/us/reference/stockbarsingle-1), and [corporate actions reference](https://docs.alpaca.markets/us/reference/corporateactions-1).

### 3.2 Market Data (marketdata.app)

Market Data's terms are clearer and disqualifying. They grant a personal, non-professional subscription license during the agreement. They prohibit redistribution and programmatic data feeds to others. Most importantly, they require the subscriber to cease using the data and delete all downloaded copies when the subscription ends. A separate venue addendum permits an exception for data incorporated into bona fide internal analyses, reports, or audit material, but that does not preserve the underlying reusable OHLCV database.

Consequences for Beacon:

| Licensing question | Finding |
|---|---|
| Personal use | PASS for an individual non-professional subscriber |
| Automated retrieval | PASS through the documented API |
| Persistent storage | PARTIAL while subscribed; not a permanent archive |
| Backups | May exist only within the active license; they remain copies subject to deletion |
| Backtesting/derived metrics | PASS during term; derived analyses may receive a narrow retention exception |
| Private application display | PASS for the subscriber; public/shared display needs commercial rights |
| Post-cancellation source-data use | FAIL |
| Deletion after cancellation | REQUIRED |
| Attribution | Not established as waived for all contemplated display; LICENSING UNCERTAIN |
| Polling | Governed by credits, concurrency, one-IP policy, and anti-redistribution rules |
| Paid plan effect | Adds depth, throughput, and fresher data; it does not remove the termination/deletion obligation in the standard terms |

Official sources: [Market Data Terms and Conditions](https://www.marketdata.app/terms/), [plan limits](https://www.marketdata.app/docs/account/plan-limits/), [pricing](https://www.marketdata.app/pricing/), [data redistribution policy](https://www.marketdata.app/docs/account/data-policies/data-redistribution/), and [CORS/private-app guidance](https://www.marketdata.app/docs/api/cors/).

### 3.3 Alpha Vantage

Alpha Vantage remains technically and operationally useful, but the provider's public terms do not clearly grant perpetual source-data retention or post-subscription use. The free plan's product limit independently prevents it from meeting the historical target: standard free access is 25 requests/day, `TIME_SERIES_DAILY` free `compact` output is only the latest 100 observations, `full` is premium, and `TIME_SERIES_DAILY_ADJUSTED` is premium.

Official sources: [Alpha Vantage API documentation](https://www.alphavantage.co/documentation/), [free limits/support](https://www.alphavantage.co/support/), [premium plans](https://www.alphavantage.co/premium/), and [Terms of Service](https://www.alphavantage.co/terms_of_service/).

## 4. Historical depth and target-symbol coverage

No API account was created and no market-data endpoint was called, so these are **documented entitlement floors, not observed first rows**.

| Provider/plan | AAPL | MSFT | SPY | QQQ | Interpretation |
|---|---|---|---|---|---|
| Alpaca Basic | 2016 service floor | 2016 service floor | 2016 service floor | 2016 service floor | Docs say US stocks/ETFs history is available since 2016; each instrument predates that floor. Exact first returned session requires an authorized proof. |
| Alpaca Algo Trader Plus | Same 2016 floor | Same | Same | Same | Paid plan changes SIP coverage and rate limits, not documented depth. |
| Market Data Free Forever | Rolling one year | Rolling one year | Rolling one year | Rolling one year | Fails Beacon's minimum three years. |
| Market Data Starter | Rolling five years | Rolling five years | Rolling five years | Rolling five years | Meets the target only while the paid subscription/license remains active. |
| Market Data Trader+ | No plan age limit stated | Same | Same | Same | “No limit” is a plan entitlement, not a documented symbol-specific inception guarantee. |
| Alpha Vantage free | Latest 100 daily observations | Same | Same | Same | Approximately four-to-five months, insufficient even for a one-year backtest. |
| Alpha Vantage premium | 20+ years advertised | 20+ years advertised | Supported ETF; exact first row not verified | Supported ETF; exact first row not verified | Technically sufficient, retention license unresolved. |

All four symbols are within Alpaca's documented “US Stocks & ETFs” coverage and Market Data's historical candles endpoint expressly covers stocks and ETFs. This research did not claim row-level availability without an API proof.

## 5. Daily bars, dates, adjustments, and corporate actions

### Alpaca

The historical bars endpoint returns aggregates for a symbol/date interval, supports a `1Day` timeframe, RFC-3339 or `YYYY-MM-DD` inclusive bounds, ascending/descending sorting, a maximum page size of 10,000 data points, and `next_page_token` pagination. Bar schemas expose timestamp, open, high, low, close, and volume (plus trade count and VWAP where available).

Adjustment choices are explicit:

- `raw`: no adjustment;
- `split`: adjust price and volume for forward/reverse splits;
- `dividend`: adjust price for cash dividends;
- `spin-off`: adjust price for spin-offs;
- `all`: apply all supported adjustments;
- adjustments may be combined.

This supports three distinct Beacon bases, but `all` should initially be labelled **all-corporate-action adjusted / total-return-like**, not “total return index,” until a proof reconciles it against stored cash dividends and split ratios. The API reference does not document a reinvestment convention or adjustment-factor formula sufficiently to make a stronger claim.

The corporate-actions endpoint supports historical `cash_dividend`, `stock_dividend`, forward/reverse/unit splits, spin-offs, mergers, name changes, and other actions. It accepts symbols, dates, quality mode, a 1,000-row page limit, and pagination. Alpaca warns that actions can arrive late and provides no creation-time guarantee; ingestion would need revisions and reconciliation.

Free Basic uses IEX. Alpaca states IEX represents about 2.5% of US market volume and recommends it for testing or cases where precise pricing is not primary. Paid SIP consolidates all US exchanges. For daily backtesting, IEX bars can differ materially from consolidated official daily open/high/low/close and especially volume. Thus Basic is adequate for an architecture proof, but not the preferred baseline if signal calibration depends on consolidated volume or exact market-wide bars.

### Market Data

The candles endpoint returns OHLCV arrays and timestamps, accepts inclusive `from`/`to` dates, has no maximum daily date range, and covers stocks or ETFs. Daily timestamps represent midnight US Eastern time on the market-session date.

Market Data documents CRSP methodology for:

- `adjustsplits` (daily default `true`): forward/reverse split adjustment;
- `adjustdividends` (daily default `true`): cash-dividend adjustment.

Calling with both false supplies the raw basis; split true/dividend false supplies split-adjusted; both true supplies a dividend-and-split-adjusted, total-return-like series. As with Alpaca, Beacon should validate factor direction and dividend ex-date behavior before calling it a reinvested total-return index.

The official material reviewed clearly establishes adjustment controls, but did not establish a supported canonical endpoint returning separate historical split and cash-dividend records with durable action identities. The pricing page broadly mentions corporate actions and earnings. Beacon needs discrete actions for audit/reconciliation, so this is `PARTIAL`, not `PASS`.

Official technical sources: [Alpaca historical bars](https://docs.alpaca.markets/us/reference/stockbarsingle-1), [Alpaca corporate actions](https://docs.alpaca.markets/us/reference/corporateactions-1), and [Market Data historical candles](https://www.marketdata.app/docs/api/stocks/candles/).

## 6. API limits and five-year ingestion estimate

Five calendar years contain roughly 1,250–1,260 US trading sessions per symbol. The estimate below excludes retries and validation re-fetches.

### Alpaca

- Basic: 200 historical API calls/minute; IEX feed; history since 2016; newest 15 minutes restricted.
- Algo Trader Plus: $99/month; 10,000 calls/minute; SIP/all-US-exchange feed; no recent-data restriction.
- Bars page limit: 10,000 points across the request; pagination token must always be honored.
- Corporate actions page limit: 1,000.

Efficient initial proof estimate:

| Fetch | Estimated requests |
|---|---:|
| Four symbols, one daily price basis through a multi-symbol request | 1 page likely (about 5,040 bars, below 10,000), but pagination must be handled |
| Raw + split-adjusted + `all` adjusted | 3 likely pages |
| Corporate actions for all four symbols/date range | 1 likely page |
| **Likely minimum** | **4 requests** |
| Conservative single-symbol implementation | 12 price requests + 1 action request = 13, before pagination |

The Basic rate limit is ample. Request efficiency does not resolve feed quality or licensing.

### Market Data

- Free Forever: 100 credits/day, one year history, standard endpoints, 24-hour delayed stock data.
- Starter: 10,000 credits/day, five years, premium endpoints; $12/month with annual commitment or $30 month-to-month.
- Trader: 100,000 credits/day, unlimited history; $30/month with annual commitment or $75 month-to-month.
- 50 concurrent request maximum and one active IP policy.
- Daily candles have no maximum date range.
- Candle cost: one credit per 1,000 returned candles.

Five years is about 1,260 candles/symbol, so one full-range response costs approximately two credits per symbol. One basis is about 8 credits; raw, split-only, and split+dividend bases are about 24 credits total. Four symbol-level HTTP requests per basis (12 total) should suffice because daily ranges need not be chunked. Extra requests would be needed for actions or validation. The free allowance can handle the volume but cannot access the date depth; Starter can handle both but imposes recurring licensing/deletion obligations.

### Alpha Vantage

The free limit is 25 calls/day, but free compact history remains only 100 observations. Premium full daily history could retrieve a symbol in one response, while Daily Adjusted returns raw OHLCV, adjusted close, dividends, and split coefficients. Four symbols are trivial in call count once premium, but neither price nor public terms make it Beacon's minimum-cost permanent archive.

## 7. Data-quality and backtesting suitability

| Concern | Alpaca | Market Data | Beacon consequence |
|---|---|---|---|
| Missing sessions | Must validate IEX/SIP rows against an exchange calendar | Must validate returned session dates | Never treat an absent row as a holiday without calendar reconciliation |
| Daily OHLC/volume representativeness | Free IEX is single-exchange and materially incomplete versus SIP | Provider describes US stock candles but independent source/feed reconciliation is still needed | Alpaca Basic volume and extremes should not calibrate production thresholds |
| Duplicate dates | Pagination/upsert design still required | Array response and retries still require idempotent keys | Unique by security, session date, source/feed, adjustment basis/version |
| Adjusted consistency | Explicit bases; action availability may lag | CRSP split/dividend flags; separate action identity unclear | Reconcile every adjustment across action dates before backtesting |
| Symbol changes | `asof` supports entity/symbol mapping across name changes | No equivalent point-in-time identity guarantee established | Store stable provider identity and mapping provenance |
| Delistings | Corporate actions include removals, but full survivorship-free universe was not established | Delisted coverage not established | Initial four-symbol proof remains survivor-biased |
| ETF support | Explicit | Explicit | SPY/QQQ technically supported; distributions are essential |
| Time semantics | RFC-3339 timestamps; normalize to US session date | Daily timestamps are midnight America/New_York | Never use retrieval date or India-local date as market date |
| Corrections | Corporate-action timing is not guaranteed | Provider data can be revised | Store fetched-at/source version and allow idempotent correction |

For the four current survivors, either provider's technically complete five-year daily series can support the 30-session warm-up, 5D/20D/60D outcomes, pullback, volatility, moving averages, and SPY comparison. That does not address survivorship bias: results for AAPL, MSFT, SPY, and QQQ cannot establish universe-wide usefulness.

## 8. Provider ranking

The ranking prioritizes licensing before convenience.

| Rank | Provider | Why |
|---|---|---|
| 🥇 conditional | **Alpaca Basic** | Best zero-cost technical proof: since-2016 depth, stocks/ETFs, explicit adjustments/actions, and ample limits. Not implementation-ready until Alpaca grants durable private storage/backups/post-account retention in writing. IEX-only bars are a data-quality limitation. |
| 🥈 | **Market Data Starter** | Five-year depth, CRSP adjustments, modest price, easy requests. It fails Beacon's permanent-storage rule because downloaded data must be deleted after termination. Suitable only if Beacon accepts an active-subscription dependency. |
| 🥉 | **Alpha Vantage** | Already integrated and valuable for current/supplemental company data. Free history is too short; full adjusted history is premium and retention rights remain unclear. |

Stooq is not ranked again here because its explicit-permission process is still pending. A favorable written response could supersede this ranking.

## 9. Recommended architecture and provider roles

Do not change Beacon yet. Preserve the intended separation:

```text
Historical market provider (not yet licensed)
        -> canonical historical adapter
        -> raw / split-adjusted / total-return-like prices
        -> discrete corporate actions
        -> PostgreSQL coverage and provenance
        -> backtester

SEC EDGAR
        -> filing-time / accession-linked XBRL facts
        -> point-in-time fundamentals
        -> PostgreSQL

Alpha Vantage
        -> current company profiles
        -> current/supplemental fundamentals and earnings
        -> symbol search and ETF profiles
```

Alpha Vantage should **not** be removed or repurposed as bulk historical ingestion on the current free plan.

## 10. Recommendation and exact next implementation stage

Before any adapter work, send Alpaca a written permission request that identifies Beacon as a private, single-user, non-commercial application and asks whether both Basic/IEX and paid/SIP data may be:

1. automatically retrieved;
2. stored in private local/Supabase PostgreSQL;
3. included in private database backups;
4. retained indefinitely;
5. displayed only to the owner;
6. used for and retained as derived metrics/backtests;
7. kept and used after the account or subscription ends;
8. used without attribution;
9. accessed from the user's country under the applicable account terms.

Ask Alpaca to identify any upstream IEX/SIP agreement, retention limit, deletion obligation, feed-specific distinction, or required paid/commercial license. Silence is not permission.

Then:

- **If Alpaca gives explicit written permission:** Stage 2C.3 should be a no-schema technical proof using an account-authorized sample for all four symbols. Compare IEX daily bars against the existing source on several sessions; verify raw/split/dividend/all adjustments; reconcile AAPL/MSFT splits and SPY/QQQ distributions; record exact oldest dates and pagination behavior; then review the adapter/schema proposal before implementation.
- **If Alpaca declines or remains ambiguous:** continue waiting a bounded period for Stooq's answer, or select a paid provider whose signed/order terms explicitly grant the desired retention. Market Data's standard terms are not that provider.
- **If Beacon relaxes permanent retention:** Market Data Starter becomes a practical $12/month annual-commitment or $30 monthly five-year source, but database deletion on termination must be an explicit architectural constraint.

No score calibration should begin until the historical source, price bases, actions, and retention rights are settled.

## 11. Sources and limitations

Primary official sources inspected on 2026-08-20:

- Alpaca: [plans and coverage](https://docs.alpaca.markets/us/docs/about-market-data-api), [historical data feeds](https://docs.alpaca.markets/us/docs/historical-stock-data-1), [bar API and adjustments](https://docs.alpaca.markets/us/reference/stockbarsingle-1), [corporate actions](https://docs.alpaca.markets/us/reference/corporateactions-1), [Terms and Conditions](https://files.alpaca.markets/disclosures/library/TermsAndConditions.pdf).
- Market Data: [historical candles](https://www.marketdata.app/docs/api/stocks/candles/), [plan limits](https://www.marketdata.app/docs/account/plan-limits/), [pricing](https://www.marketdata.app/pricing/), [Terms and Conditions](https://www.marketdata.app/terms/), [redistribution policy](https://www.marketdata.app/docs/account/data-policies/data-redistribution/), [private/public browser-use guidance](https://www.marketdata.app/docs/api/cors/).
- Alpha Vantage: [API documentation](https://www.alphavantage.co/documentation/), [support/free limits](https://www.alphavantage.co/support/), [premium plans](https://www.alphavantage.co/premium/), [Terms of Service](https://www.alphavantage.co/terms_of_service/).

Limitations:

- No authenticated provider response was requested; symbol-level oldest dates and row quality remain unverified.
- Plan pages can change. Capture the exact terms, exchange agreements, and written permission accepted at implementation time.
- “Adjusted” is not universally synonymous with a reinvested total-return index. Beacon must label and reconcile each basis.
- This document evaluates a private personal app only. Public access, multi-user use, commercialization, redistribution, or data exports require a new license review.

**NO PROVIDER IS READY TO IMPLEMENT UNDER BEACON'S CURRENT PERMANENT-STORAGE REQUIREMENT. ALPACA IS THE NEXT PERMISSION CANDIDATE.**

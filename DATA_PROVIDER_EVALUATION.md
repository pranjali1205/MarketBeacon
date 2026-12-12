# Beacon historical market-data provider evaluation

Research date: 2026-08-19.

This Stage 2C document evaluates historical market-price sources for Beacon's private, personal PostgreSQL/Supabase deployment. It makes no provider integration, schema, environment, scoring, or backtesting changes. SEC EDGAR remains the authoritative source for filings and XBRL fundamentals and is not evaluated as a price source.

## Decision

**No evaluated free source clearly satisfies all of Beacon's hard requirements: current five-year US stock/ETF history, corporate actions and auditable adjustment bases, automated retrieval, indefinite private database retention, and continued use after access or subscription ends.**

Stooq is the closest technical zero-cost candidate, but its current Terms of Service prohibit redistribution without consent and do not affirmatively grant automated bulk ingestion, durable database storage, indefinite retention, derived-data rights, or post-access use. It is therefore `LICENSING UNCERTAIN`, not implementation-ready.

Yahoo Finance/yfinance is not an acceptable workaround: yfinance is unofficial and explicitly defers to Yahoo's terms, while Yahoo prohibits automated collection without prior permission. Nasdaq Data Link's only clearly permissive US EOD collection is the old public-domain WIKI dataset, which stops in 2018; current US EOD data is premium and must be deleted when the license ends. Alpha Vantage's free plan supplies only 100 daily observations and its published terms do not clearly grant perpetual retention. Twelve Data explicitly requires deletion after termination.

## Hard licensing test

Status meanings:

- **YES:** current official terms affirmatively support the use.
- **NO:** official terms or product limits reject the use.
- **UNCERTAIN:** the official material is silent, conditional on an unreviewed dataset/order form, or requires written permission.
- **N/A:** the available dataset cannot meet Beacon's current coverage requirement.

| Provider/product | Retrieve history | Private PostgreSQL | Keep indefinitely | Personal research/backtest | Private web app | Derived metrics | No attribution | Use after access ends |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Stooq | YES, downloadable history | UNCERTAIN | UNCERTAIN | YES, subject to data licensors | UNCERTAIN | UNCERTAIN | UNCERTAIN | UNCERTAIN |
| Yahoo Finance through official Gold CSV | YES, where download is licensed | UNCERTAIN beyond ordinary offline files | UNCERTAIN | YES | UNCERTAIN | UNCERTAIN | UNCERTAIN | UNCERTAIN |
| Yahoo Finance through yfinance | Technically yes; automated collection lacks Yahoo permission | NO as a safe implementation basis | NO as a safe implementation basis | Personal-use intent does not cure collection restriction | NO as a safe implementation basis | UNCERTAIN | UNCERTAIN | UNCERTAIN |
| Nasdaq Data Link WIKI | YES, historical through March 2018 | YES; described as public domain | YES | YES | YES for public-domain data | YES | YES | YES |
| Nasdaq Data Link current US EOD | Subscription only | YES during licensed term/order | NO | Conditional on order form | Conditional | YES if non-reversible and permitted | Conditional | NO; cease use and delete/purge |
| Alpha Vantage free | Only latest 100 daily observations | UNCERTAIN | UNCERTAIN | YES, non-commercial | UNCERTAIN | Likely, but not expressly detailed for market data | UNCERTAIN | UNCERTAIN |
| Alpha Vantage premium | Full history available | UNCERTAIN | UNCERTAIN | YES under personal plan | UNCERTAIN | UNCERTAIN | UNCERTAIN | UNCERTAIN |
| Twelve Data Basic/free | API access available, plan/dataset dependent | YES only for allowed subscription duration | NO | YES, internal non-commercial | Non-display only on Basic | YES if source cannot be reconstructed | Conditional | NO; delete within 30 days |

The decisive question—“Can Beacon fetch five years now, store it permanently, and keep using it without a continuing paid subscription?”—is **NO or UNCERTAIN for every current source**. Nasdaq WIKI alone has clear perpetual rights, but its data is stale and cannot cover any five-year window ending in 2026.

## Capability and ranking matrix

| Rank | Provider | Historical depth | Adjusted prices | Dividends | Splits | ETFs | Persistent storage | Personal use | Cost | Beacon fit |
|---|---|---|---|---|---|---|---|---|---|---|
| 🥇 | Stooq | Long daily history for many US instruments | Methodology not documented clearly enough | Corporate actions shown, but canonical downloadable action feed is unclear | Same limitation | Broad US ETF pages exist, including SPY/QQQ class coverage | **LICENSING UNCERTAIN** | Permitted generally; licensed index data has extra restrictions | Free | Closest free technical option, but cannot pass the legal gate without written confirmation |
| 🥈 | Nasdaq Data Link | WIKI: long history only through 2018; current EOD is premium | WIKI supplied adjusted fields; current product varies by publisher | WIKI includes dividends | WIKI includes splits | Historical WIKI coverage does not reliably meet current ETF target | WIKI: YES; current EOD: only during term and delete afterward | Yes within dataset license | WIKI free/stale; current EOD paid | Best rights clarity for WIKI, but unusable for Beacon's present five-year window |
| 🥉 | Alpha Vantage | 20+ years technically | Daily Adjusted incorporates split/dividend events | Yes on premium adjusted endpoint | Yes | AAPL/MSFT/SPY/QQQ supported | **LICENSING UNCERTAIN** | Free/premium personal use available | Free: 25 calls/day and 100 daily points; full/adjusted premium | Existing integration helps, but free data cannot meet depth and perpetual-storage rights are unstated |
| — | Yahoo Finance/yfinance | Usually back to 1970 for supported instruments | Yahoo adjusted close uses CRSP-style split and dividend multipliers | Yes | Yes | Broad | Automated collection not authorized by Yahoo's general terms | yfinance says personal/research only | yfinance free; official CSV requires Yahoo Finance Gold | Strong technically, unacceptable licensing/automation foundation |
| — | Twelve Data | Historical API, depth depends on plan/market | Adjusted series/actions available by endpoint/entitlement | Historical dividend endpoint | Corporate-action support | US equities/ETFs | Only during subscription; deletion required | Basic is internal non-display/non-commercial | Basic free: 8 credits/minute, 800/day; paid tiers from $79/month listed | Fails indefinite retention and post-subscription requirement |

The ranking prioritizes storage rights first. It is not a recommendation to implement Stooq: first place merely means “least unsuitable among the evaluated free choices.”

## 1. Stooq

### Technical coverage

Stooq publishes downloadable daily historical CSV/bulk databases and pages for US equities and ETFs. AAPL, MSFT, SPY, and QQQ are represented using Stooq's `.US` symbology. Long histories are visible for established instruments, and daily OHLCV is suitable in principle for 5D/20D/60D outcomes, moving averages, pullback, volatility, and SPY-relative comparisons.

Material technical gaps:

- Stooq is a website/download service, not a documented, supported versioned API with an SLA.
- No official request-limit contract was found. Automated clients may be blocked or changed without notice.
- Its terms disclaim accuracy and continuous availability.
- The official documentation does not define whether downloaded OHLC is raw, split-adjusted, dividend-adjusted, or how corrections are versioned.
- Corporate actions appear on instrument pages, but no stable, documented canonical dividends/splits API was found for reconciliation.
- Timestamp semantics are market-session dates, while page timestamps are presented in site/exchange time; an adapter would need exchange-calendar validation.
- Symbol changes and delistings are not described with a stable security identifier.

### Licensing

Stooq's current Terms say users bear responsibility for decisions, continuous access is not guaranteed, and redistribution is prohibited without Stooq's consent. Separate third-party restrictions apply to licensed datasets such as S&P indices. The terms do **not** expressly say that an automated personal application may copy five years into PostgreSQL, retain it indefinitely, create and keep derived metrics, or continue using it after Stooq access ceases.

Downloading a CSV demonstrates technical availability, not a durable-storage license. Beacon should obtain written confirmation from Stooq covering:

1. automated daily and historical downloads;
2. persistent private PostgreSQL/Supabase storage;
3. indefinite retention and backups;
4. derived metrics and private display to the account owner;
5. continued use if Stooq discontinues access;
6. AAPL, MSFT, SPY, and QQQ specifically, including upstream-provider restrictions.

Until then: **LICENSING UNCERTAIN**.

Official source: [Stooq Terms of Service](https://stooq.com/terms.html). The current page was inspected directly because its content is JavaScript/browser-gated.

## 2. Yahoo Finance and yfinance

### Technical coverage

Yahoo Finance provides daily OHLCV, dividends, splits, and adjusted close for most supported equities and ETFs, often back to 1970. Yahoo defines adjusted close as close adjusted by both split and dividend multipliers following CRSP standards. This is an appropriate total-return-like basis for returns, provided corrections and action data are validated.

yfinance exposes date ranges, daily history, raw/action columns, `auto_adjust`, dividends, splits, and ETF data. Its default `auto_adjust=True` adjusts OHLC, so Beacon would have to request and label each basis explicitly. The library documents repair logic for missing sessions, 100x currency errors, duplicate/incorrect dividends, and missed split adjustments—useful evidence that source quality is not immutable.

### Licensing and access

yfinance is not affiliated with Yahoo and states that Yahoo's API is intended for personal use; it directs users to Yahoo's terms for the underlying data rights. An open-source client does not grant rights to Yahoo data.

Yahoo's current general terms prohibit collecting data by automated means without express prior permission. They also restrict building databases/archives that compete with or materially substitute for Yahoo or its data providers. Yahoo's official help now says historical CSV download requires Yahoo Finance Gold and may be unavailable for some instruments due to licensing restrictions. That supports ordinary offline CSV use, but does not clearly authorize automated PostgreSQL ingestion, indefinite retention, private-app display, or post-subscription use.

Therefore:

- manual Gold CSV: **LICENSING UNCERTAIN** for Beacon's automated durable database;
- yfinance ingestion: **NOT AN ACCEPTABLE LEGAL BASIS** without express Yahoo permission.

Official sources: [Yahoo Terms of Service](https://legal.yahoo.com/us/en/yahoo/terms/otos/index.html), [Yahoo historical download help](https://help.yahoo.com/kb/download-historical-data-yahoo-finance-sln2311.html), [Yahoo adjusted-close methodology](https://help.yahoo.com/kb/SLN28256.html), [yfinance disclaimer](https://ranaroussi.github.io/yfinance/index.html), and [yfinance download API](https://ranaroussi.github.io/yfinance/reference/api/yfinance.download.html).

## 3. Nasdaq Data Link

Nasdaq Data Link is a marketplace; API access rights and data rights are separate and dataset-specific.

### Free WIKI data

The legacy WIKI EOD US stock database is officially described as community-curated and released into the public domain. That is the strongest perpetual-storage grant found in this evaluation. It contains OHLCV, adjusted fields, dividends, and splits and can be permanently stored, transformed, and used without an ongoing subscription.

However, WIKI stopped updating in March 2018. It cannot supply 2021–2026 history, current ETF coverage, or the required current five-year baseline. It is useful only for historical test fixtures or extending older research after its quality is validated.

### Current EOD data

Current US end-of-day datasets such as QuoteMedia EOD are premium. Nasdaq's current Data License permits receiving, processing, storing, and creating non-reversible derived data only as described by the dataset/order form. Upon expiration or termination, the client must stop using and delete/purge the data, except narrow legal/audit retention.

Authenticated free API accounts have generous generic limits—300 calls/10 seconds, 2,000/10 minutes, 50,000/day—but those limits do not grant access to premium US EOD data.

Conclusion: WIKI has excellent rights but stale coverage; current EOD fails Beacon's free/perpetual requirement.

Official sources: [Nasdaq Data Link organization](https://docs.data.nasdaq.com/docs/data-organization), [API rate limits](https://docs.data.nasdaq.com/docs/rate-limits-1), [data license terms](https://data.nasdaq.com/terms), and [WIKI API metadata example](https://docs.data.nasdaq.com/v1.0/docs/in-depth-usage).

## 4. Alpha Vantage

### Technical coverage and cost

- `TIME_SERIES_DAILY` covers 20+ years of raw daily OHLCV.
- Free `outputsize=compact` returns only 100 observations.
- Full daily history requires a premium key.
- `TIME_SERIES_DAILY_ADJUSTED` is premium and supplies raw OHLCV, adjusted close, dividends, and split events over 20+ years.
- US stocks and ETFs, including the initial universe, are supported.
- The free standard limit is 25 calls/day.

Alpha Vantage's support material says adjusted data accounts for splits and cash dividends. Its daily adjusted close can support total-return outcomes, while split-only OHLC would need a defensible derivation from raw OHLC and split events.

### Licensing

The published Terms grant access/utilization of the platform and reserve Alpha Vantage's platform/data rights, but do not clearly answer Beacon's critical questions about perpetual database storage, raw historical retention after account/subscription termination, private-app display, attribution, or the scope of derived-data rights. Cancellation documentation addresses loss of high-frequency access, not retained-data rights.

Even if retention were clarified, the free endpoint cannot produce five years. Alpha Vantage remains appropriate for Beacon's current/supplemental lane, not the free historical archive.

Status: **TECHNICALLY PREMIUM; PERSISTENCE LICENSING UNCERTAIN**.

Official sources: [Alpha Vantage documentation](https://www.alphavantage.co/documentation/), [free limits](https://www.alphavantage.co/support/), [premium access](https://www.alphavantage.co/premium/), and [Terms of Service](https://www.alphavantage.co/terms_of_service/).

## 5. Twelve Data

Twelve Data was assessed as an additional plausible free API. Basic currently advertises 8 API credits/minute and 800/day for internal non-display use. Its time-series endpoint supports stocks/ETFs and date bounds, while dividend endpoints can expose long histories.

It fails the persistence test explicitly. The current terms allow internal storage only for the duration permitted by the subscription and require all provider data to be deleted within 30 days after termination or expiration. Derived data is allowed only when it cannot recreate the source. Consequently it does not offer the perpetual, subscription-independent archive Beacon requires.

Official sources: [Twelve Data pricing](https://twelvedata.com/pricing), [historical request documentation](https://support.twelvedata.com/en/articles/5214728-getting-historical-data), [API documentation](https://twelvedata.com/docs), and [Terms](https://twelvedata.com/terms).

## Adjustment-basis comparison

| Provider | Raw/as-traded | Split-adjusted | Dividend-adjusted / total-return-like | Separate actions | Beacon implication |
|---|---|---|---|---|---|
| Stooq | Not documented clearly enough | Not documented clearly enough | Not documented clearly enough | Actions visible, canonical API unclear | Cannot safely label bases without written methodology and sample validation |
| Yahoo | `Close` is raw/as displayed | Split effects included in `Adj Close`; yfinance can manipulate OHLC | `Adj Close` uses split and cash-dividend multipliers under Yahoo's CRSP-described method | Dividends and splits available | Technically adequate, legally unsuitable through unofficial automation |
| Nasdaq WIKI | Raw and adjusted columns in legacy data | Included in adjusted fields | Legacy adjusted fields/actions, but methodology/quality should be validated | Dividends and splits | Perpetual rights, but ends in 2018 |
| Nasdaq current EOD | Dataset-specific raw/adjusted fields | Publisher-specific | Publisher-specific | Dataset-specific | Paid and deletion required after license |
| Alpha Vantage | Raw daily OHLCV | Derivable from split events | Daily Adjusted adjusted close covers split/dividend events | Dividends and split coefficient | Full adjusted history is premium; storage rights unclear |
| Twelve Data | Endpoint/parameter dependent | Available through adjustment/action support | Entitlement/method dependent | Dividend and split endpoints | Must delete source data after subscription |

Beacon's requirements remain unchanged:

- raw OHLCV for default charts;
- split-adjusted OHLCV for pullback, volatility, and technical calculations;
- total-return-adjusted prices for backtest outcomes;
- discrete dividends/splits for audit and reconciliation;
- no mixing of price bases.

## Data quality and backtesting suitability

For the four-symbol survivor-only universe, any technically complete daily source can calculate 5D, 20D, and 60D outcomes, moving averages, pullback, volatility, and SPY-relative performance. Provider choice does not remove these risks:

- **Survivorship bias:** AAPL, MSFT, SPY, and QQQ are current survivors selected with hindsight. A baseline over only these securities cannot establish universe-wide signal quality.
- **Delistings/symbol changes:** Stooq and Yahoo do not provide a clearly contracted point-in-time security master. Nasdaq premium datasets may, but the free WIKI collection is frozen.
- **Corrections:** adjusted values can change when providers correct dividends, splits, or bad ticks; ingestion needs version/checksum provenance regardless of source.
- **Missing sessions:** every source must be reconciled against a US exchange calendar. A missing provider row must not be mistaken for a market holiday.
- **Dates/time zones:** daily evaluation should use the US market session date, never retrieval time or the user's local date.
- **Duplicate handling:** canonical uniqueness remains security + market date + source + adjustment basis/version, with idempotent upserts.
- **ETF distributions:** SPY and QQQ total-return results are materially wrong without cash distributions.

## Minimum-cost architecture recommendation

Do not implement a historical market provider yet. Preserve the Stage 2B boundaries:

```text
Licensed historical market provider (not yet selected)
        -> canonical provider adapter
        -> raw / split-adjusted / total-return prices + actions
        -> PostgreSQL coverage tracking
        -> backtester

SEC EDGAR
        -> point-in-time filing/XBRL normalization
        -> PostgreSQL fundamentals

Alpha Vantage
        -> existing current/supplemental data only
```

The minimum-cost next action is not code. Request written permission from Stooq for Beacon's exact private-storage use. If Stooq confirms durable personal retention and post-access use for these four symbols, repeat a technical proof against representative CSV/action responses and then proceed with `StooqHistoricalMarketDataProvider`.

If Stooq does not confirm, choose a paid provider whose order form explicitly grants:

1. private database storage and backups;
2. personal research/backtesting and private display;
3. derived metrics;
4. clear raw/action/adjustment methodology;
5. either perpetual retained-data rights or an acceptable deletion obligation.

Tiingo Power meets the active-subscription storage need but not perpetual post-subscription use. It remains a paid operational option, not a solution to Beacon's stated indefinite-retention requirement.

## Risks and limitations of this evaluation

- This is a technical/licensing assessment, not legal advice.
- Provider terms and upstream exchange licenses change; capture the accepted terms and plan at integration time.
- “Personal use” does not automatically include automation, durable storage, cloud hosting, or display in an application.
- “Download,” “offline use,” and “API access” do not necessarily grant indefinite retention.
- Private Supabase storage is still third-party-operated cloud storage and must be included explicitly in any permission request.
- Data-derived scores may be retained only when the provider's derived-data clause permits them and they cannot reconstruct restricted source data.

## Final decision

NO SUITABLE FREE PROVIDER FOUND — CONSIDER PAID OPTION

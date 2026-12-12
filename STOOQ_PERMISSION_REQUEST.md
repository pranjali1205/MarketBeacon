# Stooq permission request for Beacon

Do not send this request automatically. It is a draft for the project owner to review and submit through Stooq's official support/contact channel.

## Suggested subject

Permission request: private personal use and storage of Stooq historical data

## Proposed message

Hello Stooq team,

I am developing Beacon, a private personal application for my own investment research and historical backtesting. Beacon is a non-commercial personal project. It is not publicly deployed, does not sell or redistribute market data, and does not expose a public market-data API.

I would like to confirm whether Stooq permits the following use of historical daily data for AAPL, MSFT, SPY, and QQQ:

1. Automatically downloading historical daily market data from Stooq.
2. Using an automated or API-like retrieval process for this private personal application.
3. Storing the downloaded data persistently in a private PostgreSQL database hosted on Supabase, accessible only to me and the private application.
4. Keeping private database backups that contain the downloaded data.
5. Retaining the stored historical data indefinitely while Beacon remains personal, private, and non-commercial.
6. Displaying the stored prices and charts only inside the private application.
7. Calculating and storing derived metrics such as returns, drawdowns, moving averages, volatility, and valuation-related calculations.
8. Calculating and storing personal backtest results derived from the downloaded data.
9. Continuing to use data already downloaded and stored for this personal purpose if Stooq later discontinues the relevant service or my access to it ends.
10. Applying all of the above specifically to AAPL, MSFT, SPY, and QQQ, including any restrictions imposed by Stooq's upstream data licensors.

Could you also please confirm:

- whether attribution to Stooq or an upstream provider is required in this private application;
- whether request-rate or download-frequency restrictions apply;
- whether Stooq offers an official API or preferred method for automated historical retrieval; and
- whether any additional terms apply to automated downloads, persistent storage, backups, derived calculations, or private cloud hosting.

I am not requesting permission to redistribute or resell Stooq data, provide it to other people, or operate a public data service. I will not begin automated ingestion or persistent storage unless Stooq confirms that this intended use is permitted.

If permission depends on specific conditions, endpoints, attribution, rate limits, or an account type, please identify those conditions explicitly. A reply that I may retain and use the downloaded data after access ends would also be helpful, since that point is not clear from the public Terms of Service.

Thank you for your guidance.

Kind regards,

`<YOUR NAME>`

`<YOUR CONTACT EMAIL>`

## Where to send it

Use the official **“Write to us”** support/contact link presented on Stooq's website or the contact path reached through Stooq's official Help pages. Start from [stooq.com](https://stooq.com/) rather than using an email address copied from an unofficial directory.

Stooq's public [Terms of Service](https://stooq.com/terms.html) do not publish a dedicated licensing email, and the current indexed support information does not expose a verified licensing address. If the official contact form offers a category, select the closest option to data usage, licensing, historical data, or technical support. Keep a dated copy of the submitted request and the complete response.

## What constitutes sufficient permission

A sufficient response should come from Stooq through an official Stooq-controlled channel and affirmatively cover all material points below:

- automated retrieval is allowed, including the approved endpoint or method;
- the stated request rate/frequency is acceptable;
- AAPL, MSFT, SPY, and QQQ are covered, including upstream-provider restrictions;
- raw historical data may be stored in a private PostgreSQL/Supabase database;
- private backups are allowed;
- private chart display and personal research/backtesting are allowed;
- derived metrics and backtest results may be stored;
- retention may continue indefinitely while the application remains personal/private; and
- previously downloaded data may continue to be used if access or the relevant Stooq service later ends.

The response should also state whether attribution is required and identify any additional terms or account requirements. Conditional permission is sufficient only if Beacon can comply with every stated condition and the owner explicitly accepts them before implementation.

## Responses that remain ambiguous

The following would not clear the licensing gate:

- “personal use is allowed” without addressing automation and durable storage;
- “you may download CSV files” without addressing database ingestion and backups;
- “non-commercial use is fine” without addressing cloud storage and continued retention;
- “redistribution is prohibited” without confirming that private display is not redistribution;
- “use our download page” without an approved rate or automated-access method;
- “derived data is allowed” without clarifying retention of the underlying data;
- permission covering stocks but not SPY/QQQ or their upstream licensors;
- permission only while an account or service remains active;
- a response from an unverified third party or community forum; or
- silence or failure to object.

Any reply using phrases such as “normally,” “should be fine,” “for now,” or “subject to our terms” should be followed up until the storage, backup, retention, and post-access questions receive explicit answers.

## If Stooq does not respond

Do not treat silence as permission. Send at most one polite follow-up through the same official channel after a reasonable interval and retain the submission record. If no definitive response arrives, keep Stooq classified as `LICENSING UNCERTAIN` and do not implement or download its data for Beacon.

At that point, either reduce the project scope to data already held under a clear license or select a paid provider with explicit private-storage terms.

## Paid-provider fallback

The current documented fallback is Tiingo Power, approximately USD 30 per month for an individual account. It technically supports the required historical EOD prices, ETFs, dividends, splits, and private persistence while an eligible paid subscription remains active.

Tiingo is not a perpetual archive: its current terms require deletion of persisted Tiingo data after cancellation, expiration, or downgrade. Choose this fallback only if the project owner explicitly accepts the recurring cost and deletion obligation. If perpetual post-subscription use remains mandatory, request a provider-specific written license or order form granting that right before subscribing.

No paid plan should be purchased and no provider should be integrated solely on the basis of this draft.

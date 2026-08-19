CREATE TYPE "AssetType" AS ENUM ('STOCK', 'ETF');
CREATE TYPE "OpportunityClassification" AS ENUM ('ATTRACTIVE_PULLBACK', 'WATCH', 'NEUTRAL', 'HIGH_RISK', 'INSUFFICIENT_DATA');

CREATE TABLE "companies" (
  "id" TEXT NOT NULL, "symbol" TEXT NOT NULL, "name" TEXT NOT NULL, "exchange" TEXT,
  "asset_type" "AssetType" NOT NULL DEFAULT 'STOCK', "cik" TEXT, "sector" TEXT, "industry" TEXT,
  "country" TEXT, "description" TEXT, "market_cap" DECIMAL(24,2), "profile_source" TEXT,
  "profile_fetched_at" TIMESTAMP(3), "sec_facts_fetched_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "companies_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "price_history" (
  "id" TEXT NOT NULL, "company_id" TEXT NOT NULL, "date" DATE NOT NULL, "open" DECIMAL(18,6) NOT NULL,
  "high" DECIMAL(18,6) NOT NULL, "low" DECIMAL(18,6) NOT NULL, "close" DECIMAL(18,6) NOT NULL,
  "adjusted_close" DECIMAL(18,6), "volume" BIGINT NOT NULL, "source" TEXT NOT NULL DEFAULT 'ALPHA_VANTAGE',
  "fetched_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "price_history_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "company_fundamentals" (
  "id" TEXT NOT NULL, "company_id" TEXT NOT NULL, "as_of_date" DATE NOT NULL,
  "period_type" TEXT NOT NULL DEFAULT 'ANNUAL', "currency" TEXT, "source" TEXT NOT NULL DEFAULT 'ALPHA_VANTAGE',
  "fetched_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "revenue" DECIMAL(24,2), "revenue_growth" DOUBLE PRECISION,
  "gross_profit" DECIMAL(24,2), "gross_margin" DOUBLE PRECISION, "operating_income" DECIMAL(24,2),
  "operating_margin" DOUBLE PRECISION, "net_income" DECIMAL(24,2), "eps" DOUBLE PRECISION,
  "eps_growth" DOUBLE PRECISION, "free_cash_flow" DECIMAL(24,2), "cash" DECIMAL(24,2), "total_debt" DECIMAL(24,2),
  "shares_outstanding" DECIMAL(24,2), "pe_ratio" DOUBLE PRECISION, "forward_pe" DOUBLE PRECISION,
  "peg_ratio" DOUBLE PRECISION, "price_to_sales" DOUBLE PRECISION, "price_to_book" DOUBLE PRECISION,
  "roe" DOUBLE PRECISION, "roic" DOUBLE PRECISION, "debt_to_equity" DOUBLE PRECISION,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "company_fundamentals_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "earnings_events" (
  "id" TEXT NOT NULL, "company_id" TEXT NOT NULL, "fiscal_date" DATE NOT NULL, "reported_date" DATE,
  "estimated_eps" DOUBLE PRECISION, "reported_eps" DOUBLE PRECISION, "estimated_revenue" DECIMAL(24,2),
  "reported_revenue" DECIMAL(24,2), "surprise" DOUBLE PRECISION, "source" TEXT NOT NULL DEFAULT 'ALPHA_VANTAGE',
  "fetched_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "earnings_events_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "filings" (
  "id" TEXT NOT NULL, "company_id" TEXT NOT NULL, "accession_number" TEXT NOT NULL, "form_type" TEXT NOT NULL,
  "filing_date" DATE NOT NULL, "report_date" DATE, "primary_document" TEXT, "filing_url" TEXT NOT NULL,
  "source" TEXT NOT NULL DEFAULT 'SEC_EDGAR', "fetched_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "filings_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "opportunity_signals" (
  "id" TEXT NOT NULL, "company_id" TEXT NOT NULL, "calculated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "price_change" DOUBLE PRECISION, "valuation_score" DOUBLE PRECISION, "quality_score" DOUBLE PRECISION,
  "growth_score" DOUBLE PRECISION, "financial_health_score" DOUBLE PRECISION, "pullback_score" DOUBLE PRECISION,
  "risk_score" DOUBLE PRECISION, "overall_score" DOUBLE PRECISION, "classification" "OpportunityClassification" NOT NULL,
  "risk_classification" TEXT NOT NULL, "reasons" JSONB NOT NULL, "risks" JSONB NOT NULL,
  "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0, CONSTRAINT "opportunity_signals_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "sync_runs" (
  "id" TEXT NOT NULL, "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "completed_at" TIMESTAMP(3),
  "status" TEXT NOT NULL, "symbols_attempted" INTEGER NOT NULL DEFAULT 0, "symbols_succeeded" INTEGER NOT NULL DEFAULT 0,
  "symbols_failed" INTEGER NOT NULL DEFAULT 0, CONSTRAINT "sync_runs_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "sync_attempts" (
  "id" TEXT NOT NULL, "run_id" TEXT NOT NULL, "company_id" TEXT, "symbol" TEXT NOT NULL, "provider" TEXT NOT NULL,
  "status" TEXT NOT NULL, "error_code" TEXT, "error_message" TEXT, "retryable" BOOLEAN NOT NULL DEFAULT false,
  "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "completed_at" TIMESTAMP(3),
  CONSTRAINT "sync_attempts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "companies_symbol_key" ON "companies"("symbol");
CREATE UNIQUE INDEX "companies_cik_key" ON "companies"("cik");
CREATE INDEX "price_history_company_id_date_idx" ON "price_history"("company_id", "date" DESC);
CREATE UNIQUE INDEX "price_history_company_id_date_key" ON "price_history"("company_id", "date");
CREATE INDEX "company_fundamentals_company_id_as_of_date_idx" ON "company_fundamentals"("company_id", "as_of_date" DESC);
CREATE UNIQUE INDEX "company_fundamentals_company_id_as_of_date_key" ON "company_fundamentals"("company_id", "as_of_date");
CREATE UNIQUE INDEX "earnings_events_company_id_fiscal_date_key" ON "earnings_events"("company_id", "fiscal_date");
CREATE INDEX "filings_company_id_filing_date_idx" ON "filings"("company_id", "filing_date" DESC);
CREATE UNIQUE INDEX "filings_company_id_accession_number_key" ON "filings"("company_id", "accession_number");
CREATE INDEX "opportunity_signals_company_id_calculated_at_idx" ON "opportunity_signals"("company_id", "calculated_at" DESC);
CREATE INDEX "sync_runs_started_at_idx" ON "sync_runs"("started_at" DESC);
CREATE INDEX "sync_attempts_run_id_idx" ON "sync_attempts"("run_id");
CREATE INDEX "sync_attempts_provider_status_completed_at_idx" ON "sync_attempts"("provider", "status", "completed_at" DESC);
ALTER TABLE "price_history" ADD CONSTRAINT "price_history_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "company_fundamentals" ADD CONSTRAINT "company_fundamentals_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "earnings_events" ADD CONSTRAINT "earnings_events_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "filings" ADD CONSTRAINT "filings_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "opportunity_signals" ADD CONSTRAINT "opportunity_signals_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "sync_attempts" ADD CONSTRAINT "sync_attempts_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "sync_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "sync_attempts" ADD CONSTRAINT "sync_attempts_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

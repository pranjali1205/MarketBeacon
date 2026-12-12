CREATE TABLE "dataset_coverages" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "dataset_type" TEXT NOT NULL,
  "market" TEXT NOT NULL DEFAULT 'US_EQUITIES',
  "source" TEXT NOT NULL,
  "requested_start" DATE NOT NULL,
  "requested_end" DATE NOT NULL,
  "status" TEXT NOT NULL,
  "expected_sessions" INTEGER NOT NULL,
  "available_sessions" INTEGER NOT NULL,
  "missing_sessions" JSONB NOT NULL,
  "market_not_open" JSONB NOT NULL,
  "provider_access" TEXT NOT NULL,
  "coverage_percent" DOUBLE PRECISION NOT NULL,
  "checked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "provider_fetched_at" TIMESTAMP(3),
  CONSTRAINT "dataset_coverages_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "dataset_coverages_company_id_dataset_type_source_requested_start_requested_end_key"
  ON "dataset_coverages"("company_id", "dataset_type", "source", "requested_start", "requested_end");
CREATE INDEX "dataset_coverages_company_id_dataset_type_requested_start_requested_end_idx"
  ON "dataset_coverages"("company_id", "dataset_type", "requested_start", "requested_end");
ALTER TABLE "dataset_coverages" ADD CONSTRAINT "dataset_coverages_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

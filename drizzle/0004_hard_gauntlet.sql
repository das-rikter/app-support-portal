TRUNCATE "incidents" RESTART IDENTITY;--> statement-breakpoint
DROP INDEX "incidents_date_idx";--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "impact_start" timestamp with time zone NOT NULL;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "detected_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "acknowledged_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "mitigated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "resolved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "impact_start_source" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "detected_source" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "acknowledged_source" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "mitigated_source" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "resolved_source" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "root_cause_category" text DEFAULT '';--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "deploy_triggered" boolean;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "postmortem_url" text DEFAULT '';--> statement-breakpoint
CREATE INDEX "incidents_impact_start_idx" ON "incidents" USING btree ("impact_start");--> statement-breakpoint
ALTER TABLE "incidents" DROP COLUMN "date";--> statement-breakpoint
ALTER TABLE "incidents" DROP COLUMN "start_time";--> statement-breakpoint
ALTER TABLE "incidents" DROP COLUMN "close_date";--> statement-breakpoint
ALTER TABLE "incidents" DROP COLUMN "close_time";--> statement-breakpoint
ALTER TABLE "incidents" DROP COLUMN "resolution_date";--> statement-breakpoint
ALTER TABLE "incidents" DROP COLUMN "resolution_time";--> statement-breakpoint
ALTER TABLE "incidents" DROP COLUMN "downtime";
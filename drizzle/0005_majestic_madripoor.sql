TRUNCATE "incidents" RESTART IDENTITY;--> statement-breakpoint
ALTER TABLE "incidents" ALTER COLUMN "root_cause_category" SET DEFAULT 'unknown';--> statement-breakpoint
ALTER TABLE "incidents" ALTER COLUMN "root_cause_category" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "engaged_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "engaged_source" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "audience" text NOT NULL;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "impact_level" text NOT NULL;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "detection_method" text NOT NULL;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "detection_detail" text DEFAULT '';--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "vendor" text DEFAULT '';--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "recurring" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "related_incident_id" integer;--> statement-breakpoint
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_related_incident_id_incidents_id_fk" FOREIGN KEY ("related_incident_id") REFERENCES "public"."incidents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "incidents_related_incident_idx" ON "incidents" USING btree ("related_incident_id");--> statement-breakpoint
ALTER TABLE "incidents" DROP COLUMN "alerted";--> statement-breakpoint
ALTER TABLE "incidents" DROP COLUMN "alert_src";
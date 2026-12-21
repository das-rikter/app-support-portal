CREATE TABLE "betterstack_ignored_reports" (
	"report_id" text PRIMARY KEY NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"ignored_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "betterstack_report_id" text;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "needs_triage" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_betterstack_report_id_unique" UNIQUE("betterstack_report_id");
CREATE TABLE "root_cause_categories" (
	"value" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- The original 7 categories (lib/rootCauseCategories.ts, plan section 2).
-- sort_order steps by 10 so a new category can be slotted in between later.
INSERT INTO "root_cause_categories" ("value", "label", "description", "sort_order") VALUES
	('change', 'Change', 'Code deploys, config changes, IaC/Terraform changes, DNS changes, new requirements we introduced', 10),
	('credentials_expiration', 'Credentials & Expiration', 'Expired secrets, keys, licenses, certificates, passwords', 20),
	('infrastructure', 'Infrastructure / Server', 'Server or host faults not caused by a change or capacity', 30),
	('capacity', 'Capacity', 'Disk, memory, CPU, connection or quota exhaustion (saturation)', 40),
	('data', 'Data / Database', 'Database faults, data pipeline problems', 50),
	('vendor', 'Third-party / Vendor', 'Cloud provider outages, partner and vendor failures outside our control', 60),
	('unknown', 'Unknown / Under investigation', 'Root cause not yet determined', 70);

ALTER TYPE "public"."admission_stage" ADD VALUE IF NOT EXISTS 'CORRECTION_REQUESTED';--> statement-breakpoint
ALTER TYPE "public"."admission_stage" ADD VALUE IF NOT EXISTS 'OFFERED';--> statement-breakpoint
ALTER TYPE "public"."admission_stage" ADD VALUE IF NOT EXISTS 'WAITLISTED';--> statement-breakpoint
ALTER TYPE "public"."admission_stage" ADD VALUE IF NOT EXISTS 'DECLINED';--> statement-breakpoint
ALTER TYPE "public"."admission_stage" ADD VALUE IF NOT EXISTS 'WITHDRAWN';--> statement-breakpoint
ALTER TABLE "admissions" ADD COLUMN "reference_no" text;--> statement-breakpoint
ALTER TABLE "admissions" ADD COLUMN "route" text DEFAULT 'GENERAL' NOT NULL;--> statement-breakpoint
ALTER TABLE "admissions" ADD COLUMN "age_proof" text;--> statement-breakpoint
ALTER TABLE "admissions" ADD COLUMN "date_of_birth" date;--> statement-breakpoint
ALTER TABLE "admissions" ADD COLUMN "email" text;--> statement-breakpoint
CREATE UNIQUE INDEX "admissions_reference_uq" ON "admissions" USING btree ("reference_no") WHERE "reference_no" is not null;--> statement-breakpoint
CREATE TABLE "school_profile" (
	"school_id" text PRIMARY KEY NOT NULL REFERENCES "schools"("id") ON DELETE restrict,
	"udise_code" text NOT NULL DEFAULT 'XXXXXXXXXXX',
	"affiliation_no" text NOT NULL DEFAULT 'XXXXXXX',
	"address" text NOT NULL DEFAULT '',
	"dpo_contact" text NOT NULL DEFAULT '',
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE "master_data_values" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE restrict,
	"type" text NOT NULL,
	"value" text NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX "master_data_uq" ON "master_data_values" USING btree ("school_id","type",lower("value"));--> statement-breakpoint
CREATE TABLE "hpc_templates" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE restrict,
	"stage" text NOT NULL,
	"version" integer NOT NULL,
	"periods" jsonb NOT NULL,
	"levels" jsonb NOT NULL,
	"publication_enabled" boolean NOT NULL DEFAULT false,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hpc_templates_version_pos" CHECK ("version" > 0)
);--> statement-breakpoint
CREATE UNIQUE INDEX "hpc_templates_uq" ON "hpc_templates" USING btree ("school_id","stage","version");--> statement-breakpoint
CREATE TABLE "hpc_competencies" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE restrict,
	"stage" text NOT NULL,
	"domain" text NOT NULL,
	"code" text NOT NULL,
	"text" text NOT NULL,
	"position" integer NOT NULL DEFAULT 0
);--> statement-breakpoint
CREATE UNIQUE INDEX "hpc_competencies_uq" ON "hpc_competencies" USING btree ("school_id","stage","code");--> statement-breakpoint
CREATE TABLE "hpc_observations" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE restrict,
	"student_id" text NOT NULL REFERENCES "students"("id") ON DELETE restrict,
	"competency_id" text NOT NULL REFERENCES "hpc_competencies"("id") ON DELETE restrict,
	"term" text NOT NULL,
	"mode" text NOT NULL,
	"level" text,
	"note" text,
	"context" text,
	"event_count" integer,
	"observed_on" date NOT NULL,
	"evaluator_user_id" text NOT NULL REFERENCES "users"("id") ON DELETE restrict,
	"evaluator_role" text NOT NULL,
	"template_version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hpc_obs_mode" CHECK ("mode" in ('LEVEL','ANECDOTAL','CHECKLIST','EVENT')),
	CONSTRAINT "hpc_obs_level" CHECK ("level" is null or "level" in ('BEGINNER','PROGRESSING','PROFICIENT')),
	CONSTRAINT "hpc_obs_has_content" CHECK ("level" is not null or "note" is not null or "event_count" is not null)
);--> statement-breakpoint
CREATE INDEX "hpc_obs_student_idx" ON "hpc_observations" USING btree ("student_id","term");--> statement-breakpoint
CREATE TABLE "hpc_parent_feedback" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE restrict,
	"student_id" text NOT NULL REFERENCES "students"("id") ON DELETE restrict,
	"term" text NOT NULL,
	"enjoys" text NOT NULL DEFAULT '',
	"support" text NOT NULL DEFAULT '',
	"share" text NOT NULL DEFAULT '',
	"vaccination_complete" boolean,
	"submitted_by" text NOT NULL REFERENCES "users"("id") ON DELETE restrict,
	"submitted_on" date NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX "hpc_parent_feedback_uq" ON "hpc_parent_feedback" USING btree ("student_id","term");--> statement-breakpoint
CREATE TABLE "hpc_cards" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE restrict,
	"student_id" text NOT NULL REFERENCES "students"("id") ON DELETE restrict,
	"term" text NOT NULL,
	"stage" text NOT NULL,
	"template_version" integer NOT NULL,
	"version" integer NOT NULL DEFAULT 1,
	"state" text NOT NULL DEFAULT 'DRAFT',
	"snapshot" jsonb NOT NULL,
	"teacher_summary" text NOT NULL DEFAULT '',
	"compiled_by" text NOT NULL REFERENCES "users"("id") ON DELETE restrict,
	"moderated_by" text REFERENCES "users"("id") ON DELETE restrict,
	"published_by" text REFERENCES "users"("id") ON DELETE restrict,
	"published_at" timestamp with time zone,
	"correction_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hpc_cards_state" CHECK ("state" in ('DRAFT','SUBMITTED','MODERATED','PUBLISHED','CORRECTED'))
);--> statement-breakpoint
CREATE UNIQUE INDEX "hpc_cards_version_uq" ON "hpc_cards" USING btree ("student_id","term","version");--> statement-breakpoint
CREATE TABLE "document_types" (
	"code" text NOT NULL,
	"school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE restrict,
	"name" text NOT NULL,
	"protected" boolean NOT NULL DEFAULT false,
	"fee_hold" boolean NOT NULL DEFAULT false,
	"needs_head" boolean NOT NULL DEFAULT false,
	PRIMARY KEY ("school_id","code"),
	CONSTRAINT "document_types_protected_no_hold" CHECK (NOT ("protected" AND "fee_hold"))
);--> statement-breakpoint
CREATE TABLE "document_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE restrict,
	"student_id" text NOT NULL REFERENCES "students"("id") ON DELETE restrict,
	"type_code" text NOT NULL,
	"purpose" text NOT NULL,
	"needed_by" date,
	"status" text NOT NULL DEFAULT 'SUBMITTED',
	"requested_by" text NOT NULL REFERENCES "users"("id") ON DELETE restrict,
	"history" jsonb NOT NULL DEFAULT '[]'::jsonb,
	"issue_number" text,
	"issued_at" timestamp with time zone,
	"issued_by" text,
	"revoked_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_requests_status" CHECK ("status" in ('SUBMITTED','VERIFICATION','NEEDS_INFO','APPROVED','AWAITING_CLEARANCE','ISSUED','REJECTED','CANCELLED','REVOKED'))
);--> statement-breakpoint
CREATE UNIQUE INDEX "document_requests_issue_uq" ON "document_requests" USING btree ("issue_number") WHERE "issue_number" is not null;--> statement-breakpoint
CREATE TABLE "book_copies" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE restrict,
	"book_id" text NOT NULL REFERENCES "books"("id") ON DELETE restrict,
	"accession_no" text NOT NULL,
	"qr_code" text NOT NULL,
	"condition" text NOT NULL DEFAULT 'GOOD',
	"shelf" text,
	CONSTRAINT "book_copies_condition" CHECK ("condition" in ('GOOD','DAMAGED','LOST','WITHDRAWN'))
);--> statement-breakpoint
CREATE UNIQUE INDEX "book_copies_accession_uq" ON "book_copies" USING btree ("school_id","accession_no");--> statement-breakpoint
CREATE UNIQUE INDEX "book_copies_qr_uq" ON "book_copies" USING btree ("school_id","qr_code");--> statement-breakpoint
CREATE TABLE "loans" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL REFERENCES "schools"("id") ON DELETE restrict,
	"copy_id" text NOT NULL REFERENCES "book_copies"("id") ON DELETE restrict,
	"student_id" text NOT NULL REFERENCES "students"("id") ON DELETE restrict,
	"issued_on" date NOT NULL,
	"due_on" date NOT NULL,
	"returned_on" date,
	"issued_by" text NOT NULL REFERENCES "users"("id") ON DELETE restrict
);--> statement-breakpoint
CREATE UNIQUE INDEX "loans_one_open_per_copy_uq" ON "loans" USING btree ("copy_id") WHERE "returned_on" is null;--> statement-breakpoint
INSERT INTO "book_copies" ("id","school_id","book_id","accession_no","qr_code")
SELECT b."id" || '-c' || n, b."school_id", b."id", 'ACC-' || b."id" || '-' || lpad(n::text,3,'0'), 'QR-' || b."id" || '-' || lpad(n::text,3,'0')
FROM "books" b CROSS JOIN LATERAL generate_series(1, b."copies") AS n;

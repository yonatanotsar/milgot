CREATE TABLE "paid_studies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"organization" text DEFAULT '' NOT NULL,
	"institution" text,
	"audience" text DEFAULT 'unknown' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"pay_text" text,
	"pay_mentioned" boolean DEFAULT false NOT NULL,
	"online" boolean,
	"location" text,
	"info_url" text NOT NULL,
	"signup_url" text,
	"healthy_volunteers" boolean,
	"status" text DEFAULT 'unverified' NOT NULL,
	"last_error" text,
	"checked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "paid_studies_key_unique" UNIQUE("key")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "show_paid_studies" boolean DEFAULT false NOT NULL;
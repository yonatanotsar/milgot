ALTER TABLE "users" ADD COLUMN "auto_submit_all" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "auto_submit_all_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "standing_declaration" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "auto_open_applications" boolean DEFAULT false NOT NULL;
ALTER TABLE "mentorship_bookings" ADD COLUMN "moved_by" text;--> statement-breakpoint
ALTER TABLE "mentorship_bookings" ADD COLUMN "moved_from" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mentorship_bookings" ADD COLUMN "moves" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "mentorship_bookings" ADD CONSTRAINT "mentorship_bookings_moved_by_members_id_fk" FOREIGN KEY ("moved_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mentorship_bookings_moved_by" ON "mentorship_bookings" USING btree ("moved_by");
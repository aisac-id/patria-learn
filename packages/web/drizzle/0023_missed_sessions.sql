ALTER TABLE "members" ADD COLUMN "no_shows_forgiven_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mentorship_bookings" ADD COLUMN "no_show_at" timestamp with time zone;
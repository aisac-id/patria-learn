CREATE TABLE "mentor_session_types" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "mentor_session_types_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"mentor_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"duration_min" integer NOT NULL,
	"intake_prompt" text DEFAULT '' NOT NULL,
	"position" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "mentor_session_types_minutes" CHECK ("mentor_session_types"."duration_min" in (15, 30, 45, 60))
);
--> statement-breakpoint
ALTER TABLE "mentorship_bookings" ADD COLUMN "session_type_id" integer;--> statement-breakpoint
ALTER TABLE "mentor_session_types" ADD CONSTRAINT "mentor_session_types_mentor_id_mentor_profiles_member_id_fk" FOREIGN KEY ("mentor_id") REFERENCES "public"."mentor_profiles"("member_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mentor_session_types_mentor" ON "mentor_session_types" USING btree ("mentor_id","position");--> statement-breakpoint
ALTER TABLE "mentorship_bookings" ADD CONSTRAINT "mentorship_bookings_session_type_id_mentor_session_types_id_fk" FOREIGN KEY ("session_type_id") REFERENCES "public"."mentor_session_types"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mentorship_bookings_type" ON "mentorship_bookings" USING btree ("session_type_id");
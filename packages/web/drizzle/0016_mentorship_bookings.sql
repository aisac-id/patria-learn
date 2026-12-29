-- Written by hand: lets the rule at the end compare a text with "=". It comes with Postgres, and the owner of a database may add it.
CREATE EXTENSION IF NOT EXISTS "btree_gist";
--> statement-breakpoint
CREATE TABLE "mentorship_bookings" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "mentorship_bookings_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"mentor_id" text NOT NULL,
	"student_id" text NOT NULL,
	"course_id" integer,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"purpose" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"meeting_url" text DEFAULT '' NOT NULL,
	"mentor_note" text DEFAULT '' NOT NULL,
	"cancel_reason" text DEFAULT '' NOT NULL,
	"cancelled_by" text,
	"revision" integer DEFAULT 0 NOT NULL,
	"last_save" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mentorship_bookings_range" CHECK ("mentorship_bookings"."ends_at" > "mentorship_bookings"."starts_at"),
	CONSTRAINT "mentorship_bookings_two_people" CHECK ("mentorship_bookings"."mentor_id" <> "mentorship_bookings"."student_id"),
	CONSTRAINT "mentorship_bookings_status" CHECK ("mentorship_bookings"."status" in ('pending', 'confirmed', 'declined', 'cancelled', 'completed'))
);
--> statement-breakpoint
ALTER TABLE "mentorship_bookings" ADD CONSTRAINT "mentorship_bookings_mentor_id_members_id_fk" FOREIGN KEY ("mentor_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_bookings" ADD CONSTRAINT "mentorship_bookings_student_id_members_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_bookings" ADD CONSTRAINT "mentorship_bookings_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_bookings" ADD CONSTRAINT "mentorship_bookings_cancelled_by_members_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mentorship_bookings_mentor" ON "mentorship_bookings" USING btree ("mentor_id","starts_at");--> statement-breakpoint
CREATE INDEX "mentorship_bookings_student" ON "mentorship_bookings" USING btree ("student_id","starts_at");--> statement-breakpoint
CREATE INDEX "mentorship_bookings_course" ON "mentorship_bookings" USING btree ("course_id");--> statement-breakpoint
CREATE INDEX "mentorship_bookings_cancelled_by" ON "mentorship_bookings" USING btree ("cancelled_by");--> statement-breakpoint
-- Written by hand: no time of a mentor is booked twice. A request that waits and a confirmed session hold their time.
ALTER TABLE "mentorship_bookings" ADD CONSTRAINT "mentorship_bookings_no_overlap" EXCLUDE USING gist ("mentor_id" WITH =, tstzrange("starts_at", "ends_at") WITH &&) WHERE ("status" in ('pending', 'confirmed'));

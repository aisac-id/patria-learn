CREATE TABLE "mentorship_reviews" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "mentorship_reviews_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"booking_id" integer NOT NULL,
	"mentor_id" text NOT NULL,
	"student_id" text NOT NULL,
	"comment" text DEFAULT '' NOT NULL,
	"tags" text[] DEFAULT '{}' NOT NULL,
	"hidden_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mentorship_reviews_booking_id_unique" UNIQUE("booking_id")
);
--> statement-breakpoint
ALTER TABLE "mentorship_reviews" ADD CONSTRAINT "mentorship_reviews_booking_id_mentorship_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."mentorship_bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_reviews" ADD CONSTRAINT "mentorship_reviews_mentor_id_members_id_fk" FOREIGN KEY ("mentor_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentorship_reviews" ADD CONSTRAINT "mentorship_reviews_student_id_members_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mentorship_reviews_mentor" ON "mentorship_reviews" USING btree ("mentor_id","created_at");--> statement-breakpoint
CREATE INDEX "mentorship_reviews_student" ON "mentorship_reviews" USING btree ("student_id");
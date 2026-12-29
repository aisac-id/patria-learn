CREATE TABLE "group_session_rsvps" (
	"session_id" integer NOT NULL,
	"member_id" text NOT NULL,
	"status" text DEFAULT 'going' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_session_rsvps_session_id_member_id_pk" PRIMARY KEY("session_id","member_id"),
	CONSTRAINT "group_session_rsvps_status" CHECK ("group_session_rsvps"."status" in ('going', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "group_sessions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "group_sessions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"mentor_id" text NOT NULL,
	"course_id" integer,
	"topic_id" integer,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"capacity" integer NOT NULL,
	"meeting_url" text NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"cancel_reason" text DEFAULT '' NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"last_save" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_sessions_range" CHECK ("group_sessions"."ends_at" > "group_sessions"."starts_at"),
	CONSTRAINT "group_sessions_seats" CHECK ("group_sessions"."capacity" > 0),
	CONSTRAINT "group_sessions_status" CHECK ("group_sessions"."status" in ('scheduled', 'cancelled', 'completed'))
);
--> statement-breakpoint
ALTER TABLE "group_session_rsvps" ADD CONSTRAINT "group_session_rsvps_session_id_group_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."group_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_session_rsvps" ADD CONSTRAINT "group_session_rsvps_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_sessions" ADD CONSTRAINT "group_sessions_mentor_id_members_id_fk" FOREIGN KEY ("mentor_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_sessions" ADD CONSTRAINT "group_sessions_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_sessions" ADD CONSTRAINT "group_sessions_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "group_session_rsvps_member" ON "group_session_rsvps" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "group_sessions_start" ON "group_sessions" USING btree ("status","starts_at");--> statement-breakpoint
CREATE INDEX "group_sessions_mentor" ON "group_sessions" USING btree ("mentor_id","starts_at");--> statement-breakpoint
CREATE INDEX "group_sessions_course" ON "group_sessions" USING btree ("course_id");--> statement-breakpoint
CREATE INDEX "group_sessions_topic" ON "group_sessions" USING btree ("topic_id");
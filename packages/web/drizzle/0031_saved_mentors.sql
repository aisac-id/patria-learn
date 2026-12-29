CREATE TABLE "saved_mentors" (
	"member_id" text NOT NULL,
	"mentor_id" text NOT NULL,
	"notify_when_open" boolean DEFAULT false NOT NULL,
	"last_notified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_mentors_member_id_mentor_id_pk" PRIMARY KEY("member_id","mentor_id"),
	CONSTRAINT "saved_mentors_not_self" CHECK ("saved_mentors"."member_id" <> "saved_mentors"."mentor_id")
);
--> statement-breakpoint
ALTER TABLE "saved_mentors" ADD CONSTRAINT "saved_mentors_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_mentors" ADD CONSTRAINT "saved_mentors_mentor_id_members_id_fk" FOREIGN KEY ("mentor_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "saved_mentors_mentor" ON "saved_mentors" USING btree ("mentor_id");
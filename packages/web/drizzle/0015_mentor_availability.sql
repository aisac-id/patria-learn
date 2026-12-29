CREATE TABLE "mentor_availability" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "mentor_availability_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"mentor_id" text NOT NULL,
	"day_of_week" integer NOT NULL,
	"start_minute" integer NOT NULL,
	"end_minute" integer NOT NULL,
	CONSTRAINT "mentor_availability_day" CHECK ("mentor_availability"."day_of_week" between 0 and 6),
	CONSTRAINT "mentor_availability_range" CHECK ("mentor_availability"."start_minute" >= 0 and "mentor_availability"."end_minute" > "mentor_availability"."start_minute" and "mentor_availability"."end_minute" <= 1440)
);
--> statement-breakpoint
CREATE TABLE "mentor_availability_overrides" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "mentor_availability_overrides_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"mentor_id" text NOT NULL,
	"date" date NOT NULL,
	"available" boolean NOT NULL,
	"start_minute" integer,
	"end_minute" integer,
	CONSTRAINT "mentor_availability_overrides_range" CHECK (case when "mentor_availability_overrides"."available" then "mentor_availability_overrides"."start_minute" is not null and "mentor_availability_overrides"."end_minute" is not null and "mentor_availability_overrides"."start_minute" >= 0 and "mentor_availability_overrides"."end_minute" > "mentor_availability_overrides"."start_minute" and "mentor_availability_overrides"."end_minute" <= 1440 else "mentor_availability_overrides"."start_minute" is null and "mentor_availability_overrides"."end_minute" is null end)
);
--> statement-breakpoint
ALTER TABLE "mentor_profiles" ADD COLUMN "buffer_minutes" integer DEFAULT 15 NOT NULL;--> statement-breakpoint
ALTER TABLE "mentor_profiles" ADD COLUMN "min_notice_hours" integer DEFAULT 24 NOT NULL;--> statement-breakpoint
ALTER TABLE "mentor_profiles" ADD COLUMN "max_advance_days" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "mentor_availability" ADD CONSTRAINT "mentor_availability_mentor_id_mentor_profiles_member_id_fk" FOREIGN KEY ("mentor_id") REFERENCES "public"."mentor_profiles"("member_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_availability_overrides" ADD CONSTRAINT "mentor_availability_overrides_mentor_id_mentor_profiles_member_id_fk" FOREIGN KEY ("mentor_id") REFERENCES "public"."mentor_profiles"("member_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mentor_availability_mentor" ON "mentor_availability" USING btree ("mentor_id");--> statement-breakpoint
CREATE INDEX "mentor_availability_overrides_mentor" ON "mentor_availability_overrides" USING btree ("mentor_id","date");--> statement-breakpoint
-- safe because: only the new columns, whose defaults pass it, and the previous version never fills them
ALTER TABLE "mentor_profiles" ADD CONSTRAINT "mentor_profiles_buffer_minutes" CHECK ("mentor_profiles"."buffer_minutes" between 0 and 60);--> statement-breakpoint
-- safe because: only the new columns, whose defaults pass it, and the previous version never fills them
ALTER TABLE "mentor_profiles" ADD CONSTRAINT "mentor_profiles_notice_and_advance" CHECK ("mentor_profiles"."min_notice_hours" between 1 and 168 and "mentor_profiles"."max_advance_days" between 1 and 90 and "mentor_profiles"."max_advance_days" * 24 > "mentor_profiles"."min_notice_hours");
import { sql } from "drizzle-orm";
import { boolean, check, date, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

/** For saving: a page says which revision it started from, so it never overwrites a newer one without knowing. */
const saved = {
  revision: integer().notNull().default(0),
  /** The id the page gave its last save. The same one again means the answer got lost, not that something changed. */
  lastSave: text("last_save"),
};

/** What courses can be about. An admin edits this list, so nothing in the code may depend on a certain topic. */
export const topics = pgTable("topics", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull().unique(),
  /** Lowest first. */
  position: integer().notNull(),
  /** Hidden topics can't be picked for a new course and don't show in the filter. */
  hidden: boolean().notNull().default(false),
});

/**
 * Anyone who signed in. These four tables belong to Better Auth: it needs every column, and `server/auth.ts` says which
 * ones stay empty. Only the name is public.
 */
export const members = pgTable(
  "members",
  {
    id: text().primaryKey(),
    name: text().notNull(),
    email: text().notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text(),
    /** Ours, not Better Auth's. An admin isn't a role: `ADMIN_EMAILS` names them. docs/decisions/018-roles-student-mentor-admin.md */
    role: text({ enum: ["student", "mentor"] }).notNull().default("student"),
    /** When they answered `/onboarding`, or skipped it. Empty: signing in leads there first. */
    onboardedAt: timestamp("onboarded_at", { withTimezone: true }),
    /** An IANA name, such as "Asia/Jakarta". Empty when they never gave one. */
    timeZone: text("time_zone"),
    /** When a mentor put the list of first steps away. Here and not with their page, because they may never make one. */
    setupHiddenAt: timestamp("setup_hidden_at", { withTimezone: true }),
    /** When an admin let them ask for sessions again. What they missed until then doesn't count any more. */
    missedForgivenAt: timestamp("no_shows_forgiven_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check("members_role", sql`${table.role} in ('student', 'mentor')`)],
);

/** The topics a member wants to learn about. Only they see them. */
export const memberInterests = pgTable(
  "member_interests",
  {
    memberId: text("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    topicId: integer("topic_id").notNull().references(() => topics.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.memberId, table.topicId] }), index("member_interests_topic").on(table.topicId)],
);

/**
 * What a member says about themselves as a student, and whether they want mail. There is a row from the first time they
 * save their settings. Never for everyone: a mentor reads it with a session of that student. `server/account.ts`
 */
export const studentProfiles = pgTable("student_profiles", {
  memberId: text("member_id").primaryKey().references(() => members.id, { onDelete: "cascade" }),
  /** What they do now, such as "CS student". */
  roleNow: text("current_role").notNull().default(""),
  goals: text("learning_goals").notNull().default(""),
  /** Http or https addresses, or empty. */
  github: text("github_url").notNull().default(""),
  linkedin: text("linkedin_url").notNull().default(""),
  portfolio: text("portfolio_url").notNull().default(""),
  /** Whether they get the mails about sessions, also those they give as a mentor. */
  wantsMail: boolean("email_notifications").notNull().default(true),
  ...saved,
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Who asked to become a mentor. The member reads their own through `server/applications.ts`, and nobody else's. Deleting
 * the member deletes it. docs/decisions/018-roles-student-mentor-admin.md
 */
export const mentorApplications = pgTable(
  "mentor_applications",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    memberId: text("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    headline: text().notNull(),
    bio: text().notNull(),
    expertise: text().notNull(),
    /** An http or https address, or empty. */
    portfolioUrl: text("portfolio_url").notNull().default(""),
    status: text({ enum: ["pending", "approved", "declined"] }).notNull().default("pending"),
    /** The admin who answered. Empty again when that account is deleted: the application stays. */
    reviewedBy: text("reviewed_by").references(() => members.id, { onDelete: "set null" }),
    reviewNote: text("review_note").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  },
  (table) => [
    index("mentor_applications_member").on(table.memberId),
    index("mentor_applications_reviewer").on(table.reviewedBy),
    uniqueIndex("mentor_applications_one_pending").on(table.memberId).where(sql`${table.status} = 'pending'`),
    check("mentor_applications_status_known", sql`${table.status} in ('pending', 'approved', 'declined')`),
    check("mentor_applications_answered_has_date", sql`(${table.status} = 'pending') = (${table.reviewedAt} is null)`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: text().primaryKey(),
    token: text().notNull().unique(),
    memberId: text("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("sessions_member").on(table.memberId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: text().primaryKey(),
    /** Who this is at Google. Stays the same when the email changes. */
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    memberId: text("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text(),
    password: text(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("accounts_member").on(table.memberId), uniqueIndex("accounts_once").on(table.providerId, table.accountId)],
);

/** Sign-ins that are under way. */
export const verifications = pgTable(
  "verifications",
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("verifications_identifier").on(table.identifier)],
);

/**
 * What an author writes. Public pages read it only through `server/courses.ts`, its author only through
 * `server/writing.ts`, and an admin only through `server/admin.ts`.
 */
export const courses = pgTable(
  "courses",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    title: text().notNull(),
    description: text().notNull().default(""),
    level: text({ enum: ["Beginner", "Intermediate", "Advanced"] }).notNull(),
    /** Empty while the author of a draft hasn't picked one. */
    topicId: integer("topic_id").references(() => topics.id),
    /** One of the kit's covers. A name the kit doesn't know shows the first one. */
    cover: text().notNull().default("indigo"),
    /**
     * The author's own picture, shown in place of the cover above. A trigger on `images` (migration 0004) keeps a
     * picture that is here from being removed.
     */
    coverImage: text("cover_image").references(() => images.id),
    /** Which part of the picture shows: 0 is its left or top edge, 100 its right or bottom one. */
    coverAcross: doublePrecision("cover_across").notNull().default(50),
    coverDown: doublePrecision("cover_down").notNull().default(50),
    /** 1 is as large as it has to be to fill the card. */
    coverZoom: doublePrecision("cover_zoom").notNull().default(1),
    /** The name readers see, also in search. A copy of the member's name, which changes with it. */
    authorName: text("author_name").notNull(),
    /** Who may edit it. Nobody, when it's empty. */
    authorId: text("author_id").references(() => members.id),
    /** "draft" was never published. "unpublished" was taken off the catalog. */
    status: text({ enum: ["draft", "published", "unpublished"] }).notNull().default("draft"),
    /** The first time it was published. The newest is first in the catalog, and publishing again doesn't change it. */
    publishedAt: timestamp("published_at", { withTimezone: true }),
    /** When an admin took it off the catalog. Until an admin clears this, its author can't publish it. */
    takenOffAt: timestamp("taken_off_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** The last change to the details, the chapters or a lesson. */
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    ...saved,
  },
  (table) => [
    index("courses_author").on(table.authorId),
    index("courses_cover_image").on(table.coverImage),
    check("courses_cover_placed", sql`${table.coverAcross} between 0 and 100 and ${table.coverDown} between 0 and 100 and ${table.coverZoom} between 1 and 3`),
    check("courses_level_known", sql`${table.level} in ('Beginner', 'Intermediate', 'Advanced')`),
    check("courses_status_known", sql`${table.status} in ('draft', 'published', 'unpublished')`),
    check("courses_taken_off_not_published", sql`${table.takenOffAt} is null or ${table.status} <> 'published'`),
    check("courses_published_has_topic", sql`${table.status} <> 'published' or ${table.topicId} is not null`),
    check("courses_published_has_date", sql`${table.status} <> 'published' or ${table.publishedAt} is not null`),
  ],
);

export const chapters = pgTable(
  "chapters",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
    title: text().notNull(),
    /** Lowest first. */
    position: integer().notNull(),
  },
  (table) => [index("chapters_course").on(table.courseId)],
);

export const lessons = pgTable(
  "lessons",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    chapterId: integer("chapter_id").notNull().references(() => chapters.id, { onDelete: "cascade" }),
    title: text().notNull(),
    /** Lowest first. */
    position: integer().notNull(),
    /** Tiptap's JSON. Only `src/lesson-blocks.tsx` shows it. */
    body: jsonb().$type<unknown>().notNull(),
    /** Nothing in it yet, so readers don't see it. */
    empty: boolean().notNull().default(false),
    /** The pictures and files its body shows. Decides who may open one, and which ones nobody uses any more. */
    images: text().array().notNull().default([]),
    ...saved,
  },
  (table) => [index("lessons_chapter").on(table.chapterId), index("lessons_images").using("gin", table.images)],
);

/**
 * A picture or a file a member uploaded. Its bytes are in the image storage, under the same id. Both are here, so one
 * count gives the room a member takes, and the clean-up and the backup know both. docs/decisions/017-files.md
 */
export const images = pgTable(
  "images",
  {
    id: text().primaryKey(),
    memberId: text("member_id").notNull().references(() => members.id),
    /** Of a picture. A file has 0 for both. */
    width: integer().notNull(),
    height: integer().notNull(),
    bytes: integer().notNull(),
    /** Empty for a picture. For a file readers download, what it is: one of `fileKinds`. */
    kind: text(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** When it was uploaded, or later taken out of a lesson. An unused one is removed some time after this. */
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("images_member").on(table.memberId)],
);

/**
 * The courses a member saved, to find them again on any device. Only they see it, through `server/learning.ts`. The row
 * stays when a course is unpublished, and shows again when it is published again.
 */
export const savedCourses = pgTable(
  "saved_courses",
  {
    memberId: text("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.memberId, table.courseId] }), index("saved_courses_course").on(table.courseId)],
);

/** Which mentors a member saved, and whether they want a mail once there are free times. Only they know: a mentor doesn't see who saved them. */
export const savedMentors = pgTable(
  "saved_mentors",
  {
    memberId: text("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    mentorId: text("mentor_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    /** Until that mail went out, or they take it back. */
    tellMe: boolean("notify_when_open").notNull().default(false),
    /** When the last of those mails went out. The next one waits for `limits.openingsQuietDays`. */
    toldAt: timestamp("last_notified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.memberId, table.mentorId] }),
    index("saved_mentors_mentor").on(table.mentorId),
    check("saved_mentors_not_self", sql`${table.memberId} <> ${table.mentorId}`),
  ],
);

/** The lessons a member marked as finished. Only they see it, through `server/learning.ts`. It goes with the lesson or the member. */
export const finishedLessons = pgTable(
  "finished_lessons",
  {
    memberId: text("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    lessonId: integer("lesson_id").notNull().references(() => lessons.id, { onDelete: "cascade" }),
    finishedAt: timestamp("finished_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.memberId, table.lessonId] }), index("finished_lessons_lesson").on(table.lessonId)],
);

/**
 * A mentor's page. There is a row from the first time they save it. Everyone sees it while they have the role and it isn't
 * suspended: `server/mentors.ts`. docs/decisions/019-mentorship-booking.md
 */
export const mentorProfiles = pgTable(
  "mentor_profiles",
  {
    memberId: text("member_id").primaryKey().references(() => members.id, { onDelete: "cascade" }),
    headline: text().notNull(),
    bio: text().notNull(),
    languages: text().array().notNull().default([]),
    /** An IANA name, such as "Asia/Jakarta". */
    timeZone: text("time_zone").notNull(),
    sessionMinutes: integer("session_minutes").notNull().default(30),
    /** Between two sessions. */
    pauseMinutes: integer("buffer_minutes").notNull().default(15),
    /** The shortest notice, and how far ahead a student can ask. */
    noticeHours: integer("min_notice_hours").notNull().default(24),
    daysAhead: integer("max_advance_days").notNull().default(30),
    /** The most sessions in a day and in a week, Monday to Sunday, in their time zone. Empty: as many as fit. */
    perDay: integer("max_sessions_per_day"),
    perWeek: integer("max_sessions_per_week"),
    /** Their usual link to the call: an http or https address, or empty. Not for everyone. */
    meetingUrl: text("meeting_url").notNull().default(""),
    /** For a student who is about to book. Not for everyone. */
    bookingNote: text("booking_note").notNull().default(""),
    /** Whether they take new sessions. */
    open: boolean("open_for_sessions").notNull().default(false),
    /** When an admin took the page away. */
    suspendedAt: timestamp("suspended_at", { withTimezone: true }),
    ...saved,
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("mentor_profiles_session_minutes", sql`${table.sessionMinutes} in (30, 45, 60)`),
    check("mentor_profiles_buffer_minutes", sql`${table.pauseMinutes} between 0 and 60`),
    check("mentor_profiles_most_sessions", sql`${table.perDay} between 1 and 10 and ${table.perWeek} between 1 and 30`),
    // Longer than the shortest notice, or there would never be a time to ask for.
    check("mentor_profiles_notice_and_advance", sql`${table.noticeHours} between 1 and 168 and ${table.daysAhead} between 1 and 90 and ${table.daysAhead} * 24 > ${table.noticeHours}`),
  ],
);

/** The hours a mentor gives every week, in their own time zone, in minutes after midnight: `server/availability.ts`. */
export const mentorAvailability = pgTable(
  "mentor_availability",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    mentorId: text("mentor_id").notNull().references(() => mentorProfiles.memberId, { onDelete: "cascade" }),
    /** Monday is 0. */
    day: integer("day_of_week").notNull(),
    from: integer("start_minute").notNull(),
    /** 1440 is midnight at the end of the day. */
    to: integer("end_minute").notNull(),
  },
  (table) => [
    index("mentor_availability_mentor").on(table.mentorId),
    check("mentor_availability_day", sql`${table.day} between 0 and 6`),
    check("mentor_availability_range", sql`${table.from} >= 0 and ${table.to} > ${table.from} and ${table.to} <= 1440`),
  ],
);

/** The days on which a mentor's week doesn't count: a row for each range of such a day, or one that says it is a day off. */
export const mentorAvailabilityOverrides = pgTable(
  "mentor_availability_overrides",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    mentorId: text("mentor_id").notNull().references(() => mentorProfiles.memberId, { onDelete: "cascade" }),
    /** Where the mentor is. */
    date: date({ mode: "string" }).notNull(),
    available: boolean().notNull(),
    from: integer("start_minute"),
    to: integer("end_minute"),
  },
  (table) => [
    index("mentor_availability_overrides_mentor").on(table.mentorId, table.date),
    check(
      "mentor_availability_overrides_range",
      sql`case when ${table.available} then ${table.from} is not null and ${table.to} is not null and ${table.from} >= 0 and ${table.to} > ${table.from} and ${table.to} <= 1440 else ${table.from} is null and ${table.to} is null end`,
    ),
  ],
);

/** What a mentor offers, such as "Code review" of 30 minutes: `server/session-types.ts`. Students pick one before a time. */
export const mentorSessionTypes = pgTable(
  "mentor_session_types",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    mentorId: text("mentor_id").notNull().references(() => mentorProfiles.memberId, { onDelete: "cascade" }),
    title: text().notNull(),
    description: text().notNull().default(""),
    minutes: integer("duration_min").notNull(),
    /** What a student should write or bring. */
    intake: text("intake_prompt").notNull().default(""),
    position: integer().notNull(),
    /** Whether students can pick it. One that they can't keeps its name on the sessions it was booked for. */
    active: boolean().notNull().default(true),
  },
  (table) => [index("mentor_session_types_mentor").on(table.mentorId, table.position), check("mentor_session_types_minutes", sql`${table.minutes} in (15, 30, 45, 60)`)],
);

export const bookingStates = ["pending", "confirmed", "declined", "cancelled", "completed"] as const;

/**
 * Who asked whom for a session, and what became of it: `server/bookings.ts`. Only its two people see it.
 * drizzle/0016 also has a rule that drizzle can't write down here: no two of one mentor that are `pending` or
 * `confirmed` overlap.
 */
export const mentorshipBookings = pgTable(
  "mentorship_bookings",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    mentorId: text("mentor_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    /** Whoever asked. A mentor can ask another mentor. */
    studentId: text("student_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    /** The course it is about, if they said so. */
    courseId: integer("course_id").references(() => courses.id, { onDelete: "set null" }),
    /** The lesson of that course it is about, if they came from one. */
    lessonId: integer("lesson_id").references(() => lessons.id, { onDelete: "set null" }),
    /** Which of the things their mentor offers it is. Empty for a session of the mentor's usual length. */
    typeId: integer("session_type_id").references(() => mentorSessionTypes.id, { onDelete: "set null" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    /** What the student wants to talk about. */
    purpose: text().notNull(),
    status: text({ enum: bookingStates }).notNull().default("pending"),
    /** The link to the call: an http or https address, or empty. The student sees it once the session is confirmed. */
    meetingUrl: text("meeting_url").notNull().default(""),
    /** What the mentor writes to the student. */
    mentorNote: text("mentor_note").notNull().default(""),
    cancelReason: text("cancel_reason").notNull().default(""),
    cancelledBy: text("cancelled_by").references(() => members.id, { onDelete: "set null" }),
    /** Who moved it to its time, how often that was done, and when it was before. Empty while it has the time the student asked for. */
    movedBy: text("moved_by").references(() => members.id, { onDelete: "set null" }),
    movedFrom: timestamp("moved_from", { withTimezone: true }),
    moves: integer().notNull().default(0),
    /** When its two people were reminded, a day and an hour before. Empty again when it moves. */
    remindedDayAt: timestamp("reminder_24h_sent_at", { withTimezone: true }),
    remindedHourAt: timestamp("reminder_1h_sent_at", { withTimezone: true }),
    /** When the mentor said that the student didn't come. The session stays "confirmed", so that a version from before this knows its state. */
    missedAt: timestamp("no_show_at", { withTimezone: true }),
    /** What the mentor wrote down about the call, for both. Plain text. */
    notes: text("session_notes").notNull().default(""),
    ...saved,
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("mentorship_bookings_mentor").on(table.mentorId, table.startsAt),
    index("mentorship_bookings_student").on(table.studentId, table.startsAt),
    index("mentorship_bookings_course").on(table.courseId),
    index("mentorship_bookings_lesson").on(table.lessonId),
    index("mentorship_bookings_type").on(table.typeId),
    index("mentorship_bookings_cancelled_by").on(table.cancelledBy),
    index("mentorship_bookings_moved_by").on(table.movedBy),
    check("mentorship_bookings_range", sql`${table.endsAt} > ${table.startsAt}`),
    check("mentorship_bookings_two_people", sql`${table.mentorId} <> ${table.studentId}`),
    check("mentorship_bookings_status", sql`${table.status} in ('pending', 'confirmed', 'declined', 'cancelled', 'completed')`),
  ],
);

/** What students said about their sessions, for everyone on the mentor's page: `server/reviews.ts`. One for a session, and it goes with it or with either of the two. */
export const mentorshipReviews = pgTable(
  "mentorship_reviews",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    bookingId: integer("booking_id").notNull().unique().references(() => mentorshipBookings.id, { onDelete: "cascade" }),
    /** The two people of the session. Here too, so a mentor's page finds them without it. */
    mentorId: text("mentor_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    studentId: text("student_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    comment: text().notNull().default(""),
    /** From `reviewTags`. */
    tags: text().array().notNull().default([]),
    /** When an admin hid it. Then only its two people and the admins see it. */
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("mentorship_reviews_mentor").on(table.mentorId, table.createdAt), index("mentorship_reviews_student").on(table.studentId)],
);

/** What a mentor can help with, from the admin's list of topics. */
export const mentorTopics = pgTable(
  "mentor_topics",
  {
    mentorId: text("mentor_id").notNull().references(() => mentorProfiles.memberId, { onDelete: "cascade" }),
    topicId: integer("topic_id").notNull().references(() => topics.id),
  },
  (table) => [primaryKey({ columns: [table.mentorId, table.topicId] }), index("mentor_topics_topic").on(table.topicId)],
);

/** What a member wrote for themselves under a lesson, and whether they bookmarked it. Only they see it, through `server/learning.ts`. It goes with the lesson or the member. */
export const lessonNotes = pgTable(
  "lesson_notes",
  {
    memberId: text("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    lessonId: integer("lesson_id").notNull().references(() => lessons.id, { onDelete: "cascade" }),
    text: text().notNull().default(""),
    /** Null without a bookmark. Not part of a save of the text, so it leaves `revision` alone. */
    bookmarkedAt: timestamp("bookmarked_at", { withTimezone: true }),
    /** Of the text. */
    ...saved,
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.memberId, table.lessonId] }), index("lesson_notes_lesson").on(table.lessonId)],
);

/** What readers ask under a lesson, and the one answer its author gives. Everyone reads it once it is answered, unless it is hidden: `server/questions.ts`. It goes with the lesson, or with who asked. */
export const lessonQuestions = pgTable(
  "lesson_questions",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    lessonId: integer("lesson_id").notNull().references(() => lessons.id, { onDelete: "cascade" }),
    /** Whoever asked. */
    askerId: text("author_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    text: text("body").notNull(),
    answer: text("answer_body"),
    /** The first time it was answered: changing the answer leaves its place in the list. */
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
    /** What an admin hid, only an admin shows again. */
    hiddenByAdmin: boolean("hidden_by_admin").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("lesson_questions_lesson").on(table.lessonId, table.answeredAt),
    index("lesson_questions_author").on(table.askerId, table.createdAt),
    check("lesson_questions_answered", sql`(${table.answer} is null) = (${table.answeredAt} is null)`),
  ],
);

/** Something small to build, for readers of a course. Everyone reads it while the course is published. */
export const courseAssignments = pgTable(
  "course_assignments",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
    /** It comes after this chapter. Without one, or once that is deleted, at the end of the course. */
    chapterId: integer("chapter_id").references(() => chapters.id, { onDelete: "set null" }),
    title: text().notNull(),
    instructions: text().notNull(),
    /** Among those of one place, in the order they were added. */
    position: integer().notNull(),
    ...saved,
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("course_assignments_course").on(table.courseId, table.position), index("course_assignments_chapter").on(table.chapterId)],
);

/** What became of handed-in work. "submitted" waits for its mentor. */
export const workStates = ["submitted", "reviewed", "needs_revision"] as const;
/** What a student handed in for an assignment, and what the author of the course said about it. Only the two of them see it. */
export const assignmentSubmissions = pgTable(
  "assignment_submissions",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    assignmentId: integer("assignment_id").notNull().references(() => courseAssignments.id, { onDelete: "cascade" }),
    studentId: text("student_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    /** Where the work is: an http or https address. */
    link: text("submission_url").notNull(),
    notes: text().notNull().default(""),
    state: text("status", { enum: workStates }).notNull().default("submitted"),
    /** It stays when the student hands in again, until there is a newer one. */
    feedback: text("mentor_feedback"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    ...saved,
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** When the student handed it in last. */
    handedInAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("assignment_submissions_once").on(table.assignmentId, table.studentId),
    index("assignment_submissions_student").on(table.studentId, table.handedInAt),
    check("assignment_submissions_status", sql`${table.state} in ('submitted', 'reviewed', 'needs_revision')`),
    check("assignment_submissions_answered", sql`(${table.feedback} is null) = (${table.reviewedAt} is null) and (${table.state} = 'submitted' or ${table.feedback} is not null)`),
  ],
);

export const groupSessionStates = ["scheduled", "cancelled", "completed"] as const;
/** One mentor and many who take a seat, at a set time: `server/group-sessions.ts`. Everyone reads about it, and only who has a seat gets the link. docs/decisions/021-group-sessions.md */
export const groupSessions = pgTable(
  "group_sessions",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    mentorId: text("mentor_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    /** The course and the topic it is about, if they said so. */
    courseId: integer("course_id").references(() => courses.id, { onDelete: "set null" }),
    topicId: integer("topic_id").references(() => topics.id, { onDelete: "set null" }),
    title: text().notNull(),
    description: text().notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    /** How many seats there are. */
    capacity: integer().notNull(),
    /** The link to the call: an http or https address. Never in what everyone reads. */
    meetingUrl: text("meeting_url").notNull(),
    status: text({ enum: groupSessionStates }).notNull().default("scheduled"),
    /** How often its time or its link changed while someone had a seat. */
    moves: integer().notNull().default(0),
    cancelReason: text("cancel_reason").notNull().default(""),
    ...saved,
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("group_sessions_start").on(table.status, table.startsAt),
    index("group_sessions_mentor").on(table.mentorId, table.startsAt),
    index("group_sessions_course").on(table.courseId),
    index("group_sessions_topic").on(table.topicId),
    check("group_sessions_range", sql`${table.endsAt} > ${table.startsAt}`),
    check("group_sessions_seats", sql`${table.capacity} > 0`),
    check("group_sessions_status", sql`${table.status} in ('scheduled', 'cancelled', 'completed')`),
  ],
);

/** Who has a seat in a group session, and who gave theirs up. */
export const groupSessionRsvps = pgTable(
  "group_session_rsvps",
  {
    sessionId: integer("session_id").notNull().references(() => groupSessions.id, { onDelete: "cascade" }),
    memberId: text("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    status: text({ enum: ["going", "cancelled"] }).notNull().default("going"),
    /** When they took the seat they have. */
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.sessionId, table.memberId] }), index("group_session_rsvps_member").on(table.memberId), check("group_session_rsvps_status", sql`${table.status} in ('going', 'cancelled')`)],
);

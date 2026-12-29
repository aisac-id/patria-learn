/**
 * `ops forget-member <email> [--yes]`: deletes a member with their courses, pictures, files, applications to become a
 * mentor, page as a mentor, sessions with a mentor or a student, reviews of them, group sessions, seats in those of
 * others, questions under lessons, work handed in for assignments, topics to learn about, what they say about themselves as a student, saved courses
 * and mentors, finished lessons, notes, bookmarks, and everything about signing in. Without `--yes` it only shows what would go.
 * On a server: `bun run server forget-member …`.
 * How it is deleted, and what finishes it after a crash: `server/forget.ts`.
 */
import { and, countDistinct, eq, isNotNull, ne, sql } from "drizzle-orm";
import { db } from "../server/db";
import { assignmentSubmissions, courses, finishedLessons, groupSessionRsvps, groupSessions, images, lessonNotes, lessonQuestions, memberInterests, members, mentorApplications, mentorAvailability, mentorAvailabilityOverrides, mentorProfiles, mentorSessionTypes, mentorshipBookings, mentorshipReviews, savedCourses, savedMentors, studentProfiles } from "../server/db/schema";
import { filesToGo, finishFiles, forget } from "../server/forget";

const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(1)} MB`;
const many = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const backups = "Backups keep what was deleted for up to 30 days, and restoring one of them brings it back.";

/** Deletes the files of a member who is gone. */
async function finish(email: string) {
  const left = await finishFiles(email);
  if (left) throw new Error(`The member's data is deleted, but ${many(left, "stored file")} couldn't be deleted from the image storage. Run the same command again.`);
}

export async function forgetMember(address = "", flag?: string): Promise<string> {
  const email = address.trim().toLowerCase();
  if (!email.includes("@") || (flag !== undefined && flag !== "--yes")) throw new Error("Run it as: forget-member someone@example.org [--yes]");
  const yes = flag === "--yes";

  const [member] = await db().select().from(members).where(sql`lower(${members.email}) = ${email}`);
  if (!member) {
    const files = await filesToGo(email);
    if (files === undefined) throw new Error(`No member has the address ${email}. Nothing was deleted.`);
    if (!yes) return `This member was deleted, but up to ${many(files, "stored file")} of theirs may still be there. Add --yes to delete them.`;
    await finish(email);
    return `Finished: the stored files of ${email} are deleted.\n${backups}`;
  }

  const theirs = await db().select({ title: courses.title, status: courses.status, takenOffAt: courses.takenOffAt }).from(courses).where(eq(courses.authorId, member.id)).orderBy(courses.id);
  const uploads = await db().select({ bytes: images.bytes, kind: images.kind }).from(images).where(eq(images.memberId, member.id));
  const applications = await db().$count(mentorApplications, eq(mentorApplications.memberId, member.id));
  const page = await db().$count(mentorProfiles, eq(mentorProfiles.memberId, member.id));
  const weekly = await db().$count(mentorAvailability, eq(mentorAvailability.mentorId, member.id));
  const [{ differ }] = (await db().select({ differ: countDistinct(mentorAvailabilityOverrides.date) }).from(mentorAvailabilityOverrides).where(eq(mentorAvailabilityOverrides.mentorId, member.id))) as [{ differ: number }];
  const offers = await db().$count(mentorSessionTypes, eq(mentorSessionTypes.mentorId, member.id));
  const asked = await db().$count(mentorshipBookings, eq(mentorshipBookings.studentId, member.id));
  const given = await db().$count(mentorshipBookings, eq(mentorshipBookings.mentorId, member.id));
  const wrote = await db().$count(mentorshipReviews, eq(mentorshipReviews.studentId, member.id));
  const about = await db().$count(mentorshipReviews, eq(mentorshipReviews.mentorId, member.id));
  const planned = await db().$count(groupSessions, eq(groupSessions.mentorId, member.id));
  const seats = await db().$count(groupSessionRsvps, eq(groupSessionRsvps.memberId, member.id));
  const questions = await db().$count(lessonQuestions, eq(lessonQuestions.askerId, member.id));
  const work = await db().$count(assignmentSubmissions, eq(assignmentSubmissions.studentId, member.id));
  const [student] = await db().select().from(studentProfiles).where(eq(studentProfiles.memberId, member.id));
  const interests = await db().$count(memberInterests, eq(memberInterests.memberId, member.id));
  const saved = await db().$count(savedCourses, eq(savedCourses.memberId, member.id));
  const mentors = await db().$count(savedMentors, eq(savedMentors.memberId, member.id));
  const finished = await db().$count(finishedLessons, eq(finishedLessons.memberId, member.id));
  // An emptied note is no note any more, though its row is still there.
  const notes = await db().$count(lessonNotes, and(eq(lessonNotes.memberId, member.id), ne(lessonNotes.text, "")));
  const bookmarks = await db().$count(lessonNotes, and(eq(lessonNotes.memberId, member.id), isNotNull(lessonNotes.bookmarkedAt)));
  const line = (name: string, those: typeof uploads) => `${name}: ${those.length}, ${megabytes(those.reduce((sum, one) => sum + one.bytes, 0))}`;
  const list = [
    `Member: ${member.name} <${member.email}>`,
    `Courses: ${theirs.length}`,
    ...theirs.map((course) => `  - ${course.title} (${course.takenOffAt ? "taken off by an admin" : course.status})`),
    line("Pictures", uploads.filter((one) => one.kind === null)),
    line("Files", uploads.filter((one) => one.kind !== null)),
    `Applications to become a mentor: ${applications}`,
    `Page as a mentor: ${page ? "yes" : "no"}`,
    `Hours as a mentor: ${weekly} in a week, ${many(differ, "day")} that ${differ === 1 ? "differs" : "differ"}`,
    `What they offer as a mentor: ${offers}`,
    `Sessions: ${asked} as a student, ${given} as a mentor`,
    `Reviews: ${wrote} by them, ${about} about them`,
    `Group sessions: ${planned} as their mentor, ${many(seats, "seat")} in those of others`,
    `Questions under lessons: ${questions}`,
    `Work handed in: ${work}`,
    `Time zone: ${member.timeZone ?? "not given"}`,
    `Topics to learn about: ${interests}`,
    `About them as a student: ${student && [student.roleNow, student.goals, student.github, student.linkedin, student.portfolio].some(Boolean) ? "yes" : "no"}`,
    `Mails about sessions: ${student?.wantsMail === false ? "no" : "yes"}`,
    `Saved courses: ${saved}`,
    `Saved mentors: ${mentors}`,
    `Finished lessons: ${finished}`,
    `Notes under lessons: ${notes}`,
    `Bookmarks: ${bookmarks}`,
  ].join("\n");
  if (!yes) return `${list}\n\nNothing was deleted. Add --yes to delete all of this, with their sign-ins.\n${backups}`;

  await finish(email);
  await forget(member.id);
  await finish(email);
  return `${list}\n\nDeleted.\n${backups}`;
}

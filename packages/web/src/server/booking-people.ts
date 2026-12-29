/** Whom the mails about a session go to. Not for a page: it holds email addresses. */
import { aliasedTable, eq } from "drizzle-orm";
import { db } from "./db";
import { members, mentorProfiles, mentorshipBookings } from "./db/schema";

const [mentor, student] = [aliasedTable(members, "mentor"), aliasedTable(members, "student")];

/** A session with its two people, each with the time zone they read it in. */
export async function peopleOf(booking: number) {
  const [found] = await db()
    .select({
      startsAt: mentorshipBookings.startsAt,
      endsAt: mentorshipBookings.endsAt,
      link: mentorshipBookings.meetingUrl,
      mentor: { id: mentor.id, name: mentor.name, email: mentor.email, timeZone: mentorProfiles.timeZone },
      student: { id: student.id, name: student.name, email: student.email, timeZone: student.timeZone },
    })
    .from(mentorshipBookings)
    .innerJoin(mentor, eq(mentor.id, mentorshipBookings.mentorId))
    .innerJoin(student, eq(student.id, mentorshipBookings.studentId))
    .innerJoin(mentorProfiles, eq(mentorProfiles.memberId, mentorshipBookings.mentorId))
    .where(eq(mentorshipBookings.id, booking));
  // A student who gave no time zone reads the mentor's.
  return found && { ...found, student: { ...found.student, timeZone: found.student.timeZone ?? found.mentor.timeZone } };
}

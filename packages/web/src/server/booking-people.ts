/** Whom the mails about a session go to. Not for a page: it holds email addresses. */
import { aliasedTable, eq } from "drizzle-orm";
import { db } from "./db";
import { members, mentorProfiles, mentorshipBookings, studentProfiles } from "./db/schema";

const [mentor, student] = [aliasedTable(members, "mentor"), aliasedTable(members, "student")];
const [ofMentor, ofStudent] = [aliasedTable(studentProfiles, "of_mentor"), aliasedTable(studentProfiles, "of_student")];

/** A session with its two people, each with the time zone they read it in, and whether they want mail. */
export async function peopleOf(booking: number) {
  const [found] = await db()
    .select({
      startsAt: mentorshipBookings.startsAt,
      endsAt: mentorshipBookings.endsAt,
      link: mentorshipBookings.meetingUrl,
      mentor: { id: mentor.id, name: mentor.name, email: mentor.email, timeZone: mentorProfiles.timeZone, wantsMail: ofMentor.wantsMail },
      student: { id: student.id, name: student.name, email: student.email, timeZone: student.timeZone, wantsMail: ofStudent.wantsMail },
    })
    .from(mentorshipBookings)
    .innerJoin(mentor, eq(mentor.id, mentorshipBookings.mentorId))
    .innerJoin(student, eq(student.id, mentorshipBookings.studentId))
    .innerJoin(mentorProfiles, eq(mentorProfiles.memberId, mentorshipBookings.mentorId))
    .leftJoin(ofMentor, eq(ofMentor.memberId, mentorshipBookings.mentorId))
    .leftJoin(ofStudent, eq(ofStudent.memberId, mentorshipBookings.studentId))
    .where(eq(mentorshipBookings.id, booking));
  if (!found) return undefined;
  const { mentor: teaches, student: asked, ...session } = found;
  return {
    ...session,
    // Who never opened their settings gets mail.
    mentor: { ...teaches, wantsMail: teaches.wantsMail ?? true },
    // A student who gave no time zone reads the mentor's.
    student: { ...asked, wantsMail: asked.wantsMail ?? true, timeZone: asked.timeZone ?? teaches.timeZone },
  };
}

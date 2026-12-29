/** What a mentor still has to do before a student can book them, worked out from the database each time. */
import { eq, sql } from "drizzle-orm";
import { db } from "./db";
import { courses, members, mentorAvailability, mentorProfiles, mentorTopics } from "./db/schema";
import { mentorOnly, type Member } from "./permissions";

export type MentorSetup = {
  /** They saved their page. */
  page: boolean;
  /** Without one, nobody who looks for a topic finds them. */
  topic: boolean;
  hours: boolean;
  open: boolean;
  /** A draft counts. Not needed for sessions. */
  course: boolean;
  /** They put the list away. */
  hidden: boolean;
};

export async function mentorSetup(member: Member): Promise<MentorSetup> {
  mentorOnly(member);
  const [found] = await db()
    .select({
      page: sql<boolean>`${mentorProfiles.memberId} is not null`,
      topic: sql<boolean>`exists (select 1 from ${mentorTopics} where ${mentorTopics.mentorId} = ${members.id})`,
      hours: sql<boolean>`exists (select 1 from ${mentorAvailability} where ${mentorAvailability.mentorId} = ${members.id})`,
      open: sql<boolean>`coalesce(${mentorProfiles.open}, false)`,
      course: sql<boolean>`exists (select 1 from ${courses} where ${courses.authorId} = ${members.id})`,
      hidden: sql<boolean>`${members.setupHiddenAt} is not null`,
    })
    .from(members)
    .leftJoin(mentorProfiles, eq(mentorProfiles.memberId, members.id))
    .where(eq(members.id, member.id));
  return found!;
}

/** Whether a student can book them, as far as it is up to the mentor. */
export const isSetUp = ({ page, topic, hours, open }: MentorSetup) => page && topic && hours && open;

/** Puts the list away for good. Twice is fine. */
export async function hideSetup(member: Member): Promise<{ ok: true }> {
  mentorOnly(member);
  await db().update(members).set({ setupHiddenAt: sql`coalesce(${members.setupHiddenAt}, now())` }).where(eq(members.id, member.id));
  return { ok: true };
}

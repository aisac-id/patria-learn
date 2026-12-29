/** What `/my-learning` puts together for one member besides what they saved: their next sessions, and what else could fit them. */
import { and, asc, desc, eq, inArray, isNull, ne, notExists, or, sql, type SQL } from "drizzle-orm";
import { nextSessions } from "./booking-states";
import { hasWords, isPublished, lessonCount, summary } from "./courses";
import { db } from "./db";
import { chapters, courses, finishedLessons, groupSessions, lessons, memberInterests, members, mentorProfiles, mentorTopics, savedCourses, savedMentors, topics } from "./db/schema";
import { seatsOf } from "./group-sessions";
import { cardsOf, isShown } from "./mentors";
import type { Member } from "./permissions";

export const upcomingShown = 3;

/** The next few of their sessions, whether asked for or with a seat in a group. One that was called off is only on `/my-sessions`. */
export async function upcomingOf(member: Member, now = new Date()) {
  const [booked, seats] = await Promise.all([nextSessions(member, now), seatsOf(member, now)]);
  const next = [
    ...booked.map((session) => ({ group: false as const, session })),
    ...seats.filter(({ status }) => status === "scheduled").map((session) => ({ group: true as const, session })),
  ]
    .sort((a, b) => +a.session.startsAt - +b.session.startsAt)
    .slice(0, upcomingShown);
  // They have a seat in each of these, so they may know where the call is.
  const groups = next.filter(({ group }) => group).map(({ session }) => session.id);
  const links = groups.length ? await db().select({ id: groupSessions.id, link: groupSessions.meetingUrl }).from(groupSessions).where(inArray(groupSessions.id, groups)) : [];
  return next.map((each) => (each.group ? { ...each, link: links.find(({ id }) => id === each.session.id)?.link ?? "" } : { ...each, link: each.session.link }));
}
export type Upcoming = Awaited<ReturnType<typeof upcomingOf>>[number];

export const recommendedShown = 4;

/** Whether there is something in the course that they didn't finish. */
const hasNews = (member: Member) => sql`exists (
  select from ${chapters} join ${lessons} on ${lessons.chapterId} = ${chapters.id}
  where ${chapters.courseId} = ${courses.id} and ${hasWords}
    and not exists (select from ${finishedLessons} where ${finishedLessons.lessonId} = ${lessons.id} and ${finishedLessons.memberId} = ${member.id}))`;

const newestCourses = (member: Member, inTopics?: SQL) =>
  db()
    .select({ ...summary, lessonCount })
    .from(courses)
    .innerJoin(topics, eq(topics.id, courses.topicId))
    .where(
      and(
        isPublished,
        or(isNull(courses.authorId), ne(courses.authorId, member.id)),
        hasNews(member),
        notExists(db().select({ one: sql`1` }).from(savedCourses).where(and(eq(savedCourses.memberId, member.id), eq(savedCourses.courseId, courses.id)))),
        inTopics,
      ),
    )
    .orderBy(desc(courses.publishedAt), desc(courses.id))
    .limit(recommendedShown);

const openMentors = async (member: Member, inTopics?: SQL) =>
  cardsOf(
    await db()
      .select({ id: members.id, name: members.name, headline: mentorProfiles.headline, open: mentorProfiles.open })
      .from(mentorProfiles)
      .innerJoin(members, eq(members.id, mentorProfiles.memberId))
      .where(
        and(
          isShown,
          eq(mentorProfiles.open, true),
          ne(members.id, member.id),
          notExists(db().select({ one: sql`1` }).from(savedMentors).where(and(eq(savedMentors.memberId, member.id), eq(savedMentors.mentorId, members.id)))),
          inTopics,
        ),
      )
      .orderBy(desc(mentorProfiles.createdAt), asc(members.id))
      .limit(recommendedShown),
  );

/**
 * A few published courses and open mentors they don't know yet: not saved, not finished and not their own. `from` says
 * how they were picked: by the `topics` they chose, or the `newest`, because they chose none or because there is nothing
 * in those (`none-left`).
 */
export async function recommendedFor(member: Member) {
  const chosen = db().select({ id: memberInterests.topicId }).from(memberInterests).where(eq(memberInterests.memberId, member.id));
  const [picked, fitCourses, fitMentors] = await Promise.all([
    chosen,
    newestCourses(member, inArray(courses.topicId, chosen)),
    openMentors(member, sql`exists (select from ${mentorTopics} where ${mentorTopics.mentorId} = ${members.id} and ${mentorTopics.topicId} in ${chosen})`),
  ]);
  if (fitCourses.length || fitMentors.length) return { courses: fitCourses, mentors: fitMentors, from: "topics" as const };
  const [newest, open] = await Promise.all([newestCourses(member), openMentors(member)]);
  return { courses: newest, mentors: open, from: picked.length ? ("none-left" as const) : ("newest" as const) };
}

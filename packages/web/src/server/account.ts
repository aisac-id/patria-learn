/**
 * What a member sets for themselves: their time zone, topics to learn about, who they are as a student, and whether they
 * want mail. Nobody else sees it, except who they are as a student: a mentor reads that with a session they asked them for.
 */
import { and, eq, gt, inArray, notInArray, or } from "drizzle-orm";
import { after } from "next/server";
import { z } from "zod";
import { deleteWord, limits } from "../limits";
import { cleanLine, cleanText } from "../text";
import { knownZone } from "../time-zone";
import { webAddress } from "../web-address";
import { holdsTime } from "./availability";
import { db } from "./db";
import { groupSessions, memberInterests, members, mentorshipBookings, studentProfiles, topics } from "./db/schema";
import { finishFiles, forget } from "./forget";
import type { Member } from "./permissions";
import { saving, type Refusal } from "./writing";

const own = {
  roleNow: studentProfiles.roleNow,
  goals: studentProfiles.goals,
  github: studentProfiles.github,
  linkedin: studentProfiles.linkedin,
  portfolio: studentProfiles.portfolio,
  wantsMail: studentProfiles.wantsMail,
  revision: studentProfiles.revision,
};
const start = { roleNow: "", goals: "", github: "", linkedin: "", portfolio: "", wantsMail: true, revision: 0 };

/** Everything they set, also before they saved it the first time. */
export async function mySettings(member: Member) {
  const [[found], [kept], picked] = await Promise.all([
    db().select({ timeZone: members.timeZone }).from(members).where(eq(members.id, member.id)),
    db().select(own).from(studentProfiles).where(eq(studentProfiles.memberId, member.id)),
    // Also the ones an admin hid later: they stay until the member takes them away.
    db().select({ id: topics.id, name: topics.name }).from(memberInterests).innerJoin(topics, eq(topics.id, memberInterests.topicId)).where(eq(memberInterests.memberId, member.id)).orderBy(topics.position, topics.name),
  ]);
  return { ...(kept ?? start), timeZone: found?.timeZone ?? "", topics: picked };
}
export type MySettings = Awaited<ReturnType<typeof mySettings>>;

/** Whether they get mail. Who never saved their settings does. */
export async function wantsMail(member: Member) {
  const [found] = await db().select({ wantsMail: studentProfiles.wantsMail }).from(studentProfiles).where(eq(studentProfiles.memberId, member.id));
  return found?.wantsMail ?? true;
}

/** Nothing, or an address on the web. Without "https://" in front it gets that. */
const link = z
  .string()
  .transform((typed) => (cleanLine(typed) ? webAddress(typed) : ""))
  .pipe(z.string().max(limits.link));
const settings = saving.extend({
  /** Empty while they never gave one. */
  timeZone: z.string().transform((typed) => (typed === "" ? "" : knownZone(typed))).pipe(z.string()),
  topics: z
    .array(z.int().positive().max(2_147_483_647))
    .transform((picked) => [...new Set(picked)])
    .pipe(z.array(z.number()).max(limits.interests)),
  roleNow: z.string().transform(cleanLine).pipe(z.string().max(limits.roleNow)),
  goals: z.string().transform(cleanText).pipe(z.string().max(limits.goals)),
  github: link,
  linkedin: link,
  portfolio: link,
  wantsMail: z.boolean(),
});

/** Saves all of it at once, by the rules of `saving.ts`: "changed" when it was saved from somewhere else since. */
export async function saveSettings(member: Member, input: unknown): Promise<{ ok: true; revision: number } | { ok: false; why: Refusal }> {
  const { success, data } = settings.safeParse(input);
  if (!success) return { ok: false, why: "invalid" };
  const { revision, save, by: _, topics: picked, timeZone, ...written } = data;
  return db().transaction(async (tx) => {
    // One after the other, also the first two: then there is no row yet to hold on to.
    await tx.select({ id: members.id }).from(members).where(eq(members.id, member.id)).for("no key update");
    const [now] = await tx.select({ revision: studentProfiles.revision, lastSave: studentProfiles.lastSave }).from(studentProfiles).where(eq(studentProfiles.memberId, member.id));
    // Saved before, and only the answer got lost.
    if (now?.lastSave === save) return { ok: true, revision: revision + 1 };
    if ((now?.revision ?? 0) !== revision) return { ok: false, why: "changed" };

    const before = (await tx.select({ id: memberInterests.topicId }).from(memberInterests).where(eq(memberInterests.memberId, member.id))).map(({ id }) => id);
    const added = picked.filter((id) => !before.includes(id));
    if (added.length && (await tx.$count(topics, and(inArray(topics.id, added), eq(topics.hidden, false)))) !== added.length) return { ok: false, why: "invalid" };

    const values = { ...written, revision: revision + 1, lastSave: save, updatedAt: new Date() };
    await tx.insert(studentProfiles).values({ memberId: member.id, ...values }).onConflictDoUpdate({ target: studentProfiles.memberId, set: values });
    await tx.update(members).set({ timeZone: timeZone || null }).where(eq(members.id, member.id));
    await tx.delete(memberInterests).where(and(eq(memberInterests.memberId, member.id), picked.length ? notInArray(memberInterests.topicId, picked) : undefined));
    if (added.length) await tx.insert(memberInterests).values(added.map((topicId) => ({ memberId: member.id, topicId })));
    return { ok: true, revision: revision + 1 };
  });
}

/** The sessions that are ahead and that someone else counts on: with one person, and those they give for many. */
export async function countedOn(member: Member, now = new Date()) {
  const [sessions, group] = await Promise.all([
    db().$count(mentorshipBookings, and(or(eq(mentorshipBookings.mentorId, member.id), eq(mentorshipBookings.studentId, member.id)), holdsTime(now), gt(mentorshipBookings.endsAt, now))),
    db().$count(groupSessions, and(eq(groupSessions.mentorId, member.id), eq(groupSessions.status, "scheduled"), gt(groupSessions.endsAt, now))),
  ]);
  return { sessions, group };
}

/** What they type to delete their account. */
const sure = z.object({ typed: z.literal(deleteWord) });
/** Deletes the member who asks, with everything of theirs. They are signed out everywhere at once: their sign-ins go too. */
export async function deleteAccount(member: Member, input: unknown): Promise<{ ok: true } | { ok: false; why: "invalid" }> {
  if (!sure.safeParse(input).success) return { ok: false, why: "invalid" };
  const email = await forget(member.id);
  // Their files may be many. What can't be deleted now, the nightly clean-up tries again.
  if (email) after(() => finishFiles(email));
  return { ok: true };
}

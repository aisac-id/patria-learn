/**
 * Mentors' pages. Everything here that is for everyone starts from `isShown`, so none of it returns a page that an admin
 * suspended, or one of somebody who isn't a mentor any more. Changing a page is only for the mentor themselves.
 */
import { and, asc, desc, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { cache } from "react";
import { z } from "zod";
import { authorFrom } from "../address";
import { limits, sessionLengths } from "../limits";
import { cleanLine, cleanText } from "../text";
import { knownZone } from "../time-zone";
import { webAddress } from "../web-address";
import { everyWord, has, publishedAmounts, searchable, wordsOf } from "./courses";
import { db } from "./db";
import { members, mentorProfiles, mentorTopics, topics } from "./db/schema";
import { mentorOnly, type Member } from "./permissions";
import { saving, type Refusal } from "./writing";

/** Whether everyone sees a mentor's page. */
export const isShown = and(eq(members.role, "mentor"), isNull(mentorProfiles.suspendedAt));

/** A mentor's page, for everyone, or undefined. Their link to the call and their note for students aren't in it. */
export const publicMentor = cache(async (id: string) => {
  const [found] = await db()
    .select({
      id: members.id,
      name: members.name,
      headline: mentorProfiles.headline,
      bio: mentorProfiles.bio,
      languages: mentorProfiles.languages,
      timeZone: mentorProfiles.timeZone,
      sessionMinutes: mentorProfiles.sessionMinutes,
      open: mentorProfiles.open,
    })
    .from(mentorProfiles)
    .innerJoin(members, eq(members.id, mentorProfiles.memberId))
    .where(and(isShown, eq(members.id, authorFrom(id) ?? "")));
  return found && { ...found, topics: await topicsOf(id) };
});

/** Whether everyone can open this member's page as a mentor. */
export async function hasMentorPage(memberId: string, from: Pick<ReturnType<typeof db>, "select"> = db()) {
  const found = await from.select({ id: members.id }).from(mentorProfiles).innerJoin(members, eq(members.id, mentorProfiles.memberId)).where(and(isShown, eq(members.id, memberId)));
  return found.length > 0;
}

/** Also the ones an admin hid later: they are still true. */
const topicsOf = (mentorId: string) =>
  db()
    .select({ id: topics.id, name: topics.name })
    .from(mentorTopics)
    .innerJoin(topics, eq(topics.id, mentorTopics.topicId))
    .where(eq(mentorTopics.mentorId, mentorId))
    .orderBy(asc(topics.position), asc(topics.name));

export const mentorsPerPage = 24;

/** What a search looks in: everything on the card and on the page, except the time zone. */
const written = searchable(sql`concat_ws(chr(10), ${members.name}, ${mentorProfiles.headline}, ${mentorProfiles.bio}, array_to_string(${mentorProfiles.languages}, chr(10)),
  (select string_agg(${topics.name}, chr(10)) from ${mentorTopics} join ${topics} on ${topics.id} = ${mentorTopics.topicId} where ${mentorTopics.mentorId} = ${mentorProfiles.memberId}))`);
/** `with found as (…)`: the shown pages with every word. As for the catalog, the words of each page are gathered once, however many are looked for. */
function gathered(search: string) {
  const words = wordsOf(search);
  return sql`
    with texts as materialized (
      select ${members.id} as id, ${members.name} as name, ${mentorProfiles.headline} as headline, ${mentorProfiles.open} as open, ${mentorProfiles.createdAt} as created,
        ${words.length ? written : sql`''`} as written
      from ${mentorProfiles} join ${members} on ${members.id} = ${mentorProfiles.memberId}
      where ${isShown}
    ), found as (
      select id, name, headline, open, created from texts where ${everyWord(words, (word) => has(sql`written`, word)) ?? sql`true`}
    )`;
}

/** One page of the list: who is open first, and of those the newest page. A page past the end shows the last one. */
export async function listMentors({ topicId, openOnly = false, search = "", page = 1 }: { topicId?: number; openOnly?: boolean; search?: string; page?: number } = {}) {
  const asked = Math.min(Math.max(1, Number.isInteger(page) ? page : 1), Number.MAX_SAFE_INTEGER);
  const helpsWith = topicId === undefined ? sql`true` : sql`exists (select from ${mentorTopics} where ${mentorTopics.mentorId} = found.id and ${mentorTopics.topicId} = ${topicId})`;
  const { rows: found } = await db().execute<{ id: string; name: string; headline: string; open: boolean; total: number }>(sql`
    ${gathered(search)}, kept as materialized (
      select * from found where ${openOnly ? sql`open` : sql`true`} and ${helpsWith}
    )
    select id, name, headline, open, (select count(*) from kept)::int as total from kept
    order by open desc, created desc, id
    limit ${mentorsPerPage} offset (select least(${asked - 1}::bigint, greatest(count(*) - 1, 0) / ${mentorsPerPage}::int) * ${mentorsPerPage}::int from kept)`);
  const total = found[0]?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / mentorsPerPage));
  const mentors = await cardsOf(found.map(({ total: _, ...mentor }) => mentor));
  return { mentors, total, page: Math.min(asked, pageCount), pageCount };
}

/** Adds what a card also says: their topics, and how many courses they published. */
export async function cardsOf<Mentor extends { id: string }>(rows: Mentor[]) {
  const ids = rows.map(({ id }) => id);
  const [named, amounts] = await Promise.all([
    db()
      .select({ mentorId: mentorTopics.mentorId, name: topics.name })
      .from(mentorTopics)
      .innerJoin(topics, eq(topics.id, mentorTopics.topicId))
      .where(inArray(mentorTopics.mentorId, ids))
      .orderBy(asc(topics.position), asc(topics.name)),
    publishedAmounts(ids),
  ]);
  return rows.map((mentor) => ({ ...mentor, topics: named.filter(({ mentorId }) => mentorId === mentor.id).map(({ name }) => name), courseCount: amounts.get(mentor.id) ?? 0 }));
}

/** How many mentors a search finds, and how many of them are open: altogether, and for each topic that has any. */
export async function countMentors(search = "") {
  const amounts = sql`count(*)::int as total, (count(*) filter (where open))::int as open`;
  const { rows } = await db().execute<{ topicId: number | null; total: number; open: number }>(sql`
    ${gathered(search)}
    select null::int as "topicId", ${amounts} from found
    union all
    select ${mentorTopics.topicId}, ${amounts} from found join ${mentorTopics} on ${mentorTopics.mentorId} = found.id group by 1`);
  const of = ({ total, open }: { total: number; open: number }) => ({ total, open });
  return { all: of(rows.find(({ topicId }) => topicId === null)!), topics: new Map(rows.flatMap((row) => (row.topicId === null ? [] : [[row.topicId, of(row)] as const]))) };
}

/** Whose pages a sitemap lists. */
export const shownMentors = (most: number) =>
  db()
    .select({ id: members.id })
    .from(mentorProfiles)
    .innerJoin(members, eq(members.id, mentorProfiles.memberId))
    .where(isShown)
    .orderBy(desc(mentorProfiles.createdAt), asc(members.id))
    .limit(most);

/** Everything a mentor wrote on their own page, or undefined before they saved it the first time. */
export async function myMentorPage(member: Member) {
  mentorOnly(member);
  const [found] = await db()
    .select({
      headline: mentorProfiles.headline,
      bio: mentorProfiles.bio,
      languages: mentorProfiles.languages,
      timeZone: mentorProfiles.timeZone,
      sessionMinutes: mentorProfiles.sessionMinutes,
      meetingUrl: mentorProfiles.meetingUrl,
      bookingNote: mentorProfiles.bookingNote,
      open: mentorProfiles.open,
      suspendedAt: mentorProfiles.suspendedAt,
      revision: mentorProfiles.revision,
    })
    .from(mentorProfiles)
    .where(eq(mentorProfiles.memberId, member.id));
  if (!found) return undefined;
  const { suspendedAt, ...page } = found;
  return { ...page, suspended: suspendedAt !== null, topics: await topicsOf(member.id) };
}
export type MyMentorPage = NonNullable<Awaited<ReturnType<typeof myMentorPage>>>;

const line = (most: number) => z.string().transform(cleanLine).pipe(z.string().min(1).max(most));
/** Each one once, whatever its capitals. */
const once = (all: string[]) => all.filter((one, at) => all.findIndex((other) => other.toLowerCase() === one.toLowerCase()) === at);
const page = saving.extend({
  headline: line(limits.headline),
  bio: z.string().transform(cleanText).pipe(z.string().min(1).max(limits.bio)),
  languages: z
    .array(z.string())
    .transform((typed) => once(typed.map(cleanLine).filter(Boolean)))
    .pipe(z.array(z.string().max(limits.language)).min(1).max(limits.languages)),
  topics: z
    .array(z.int().positive().max(2_147_483_647))
    .transform((picked) => [...new Set(picked)])
    .pipe(z.array(z.number()).max(limits.topicsOfMentor)),
  timeZone: z.string().transform(knownZone).pipe(z.string()),
  sessionMinutes: z.literal(sessionLengths),
  /** Nothing, or an address on the web. Without "https://" in front it gets that. */
  meetingUrl: z
    .string()
    .transform((typed) => (cleanLine(typed) ? webAddress(typed) : ""))
    .pipe(z.string().max(limits.link)),
  bookingNote: z.string().transform(cleanText).pipe(z.string().max(limits.bookingNote)),
  open: z.boolean(),
});

/**
 * Saves a mentor's own page, and makes it the first time. By the rules of `saving.ts`: "changed" when it was saved from
 * somewhere else since. A topic they pick has to be on the list; one that an admin hid later can stay.
 */
export async function saveMentorPage(member: Member, input: unknown): Promise<{ ok: true; revision: number } | { ok: false; why: Refusal }> {
  mentorOnly(member);
  const { success, data } = page.safeParse(input);
  if (!success) return { ok: false, why: "invalid" };
  const { revision, save, by: _, topics: picked, ...written } = data;
  return db().transaction(async (tx) => {
    // One after the other, also the first two: then there is no page yet to hold on to.
    await tx.select({ id: members.id }).from(members).where(eq(members.id, member.id)).for("no key update");
    const [now] = await tx.select({ revision: mentorProfiles.revision, lastSave: mentorProfiles.lastSave }).from(mentorProfiles).where(eq(mentorProfiles.memberId, member.id));
    // Saved before, and only the answer got lost.
    if (now?.lastSave === save) return { ok: true, revision: revision + 1 };
    if ((now?.revision ?? 0) !== revision) return { ok: false, why: "changed" };

    const before = (await tx.select({ id: mentorTopics.topicId }).from(mentorTopics).where(eq(mentorTopics.mentorId, member.id))).map(({ id }) => id);
    const added = picked.filter((id) => !before.includes(id));
    if (added.length && (await tx.$count(topics, and(inArray(topics.id, added), eq(topics.hidden, false)))) !== added.length) return { ok: false, why: "invalid" };

    const values = { ...written, revision: revision + 1, lastSave: save, updatedAt: new Date() };
    await tx.insert(mentorProfiles).values({ memberId: member.id, ...values }).onConflictDoUpdate({ target: mentorProfiles.memberId, set: values });
    await tx.delete(mentorTopics).where(and(eq(mentorTopics.mentorId, member.id), picked.length ? notInArray(mentorTopics.topicId, picked) : undefined));
    if (added.length) await tx.insert(mentorTopics).values(added.map((topicId) => ({ mentorId: member.id, topicId })));
    return { ok: true, revision: revision + 1 };
  });
}

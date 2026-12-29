import { eq, sql } from "drizzle-orm";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { POST } from "../app/api/my-mentorship/checklist/dismiss/route";
import { useTestDatabase } from "./db/for-tests";
import { courses, members, mentorAvailability, mentorProfiles, mentorTopics, topics } from "./db/schema";
import { currentMember } from "./member";
import { hideSetup, isSetUp, mentorSetup } from "./mentor-setup";
import { NotAllowed, type Member } from "./permissions";

vi.mock("./settings", () => ({ settings: () => ({ SITE_ADDRESS: "http://site.test" }) }));
vi.mock("./member", () => ({ currentMember: vi.fn() }));

const member = (id: string, role: Member["role"]): Member => ({ id, name: id, image: null, role, isAdmin: false });
const [rina, dimas, wulan] = [member("rina", "mentor"), member("dimas", "mentor"), member("wulan", "student")];
const none = { page: false, topic: false, hours: false, open: false, course: false, hidden: false };
let db: Awaited<ReturnType<typeof useTestDatabase>>;
beforeAll(async () => {
  db = await useTestDatabase();
}, 30_000);
beforeEach(async () => {
  await db.execute(sql`truncate members, topics, courses, mentor_profiles, mentor_topics, mentor_availability restart identity cascade`);
  await db.insert(members).values([rina, dimas, wulan].map(({ id, name, role }) => ({ id, name, role, email: `${id}@example.com` })));
  await db.insert(topics).values({ name: "Design", position: 1 });
  // Another mentor has all of it, which says nothing about Rina.
  await db.insert(mentorProfiles).values({ memberId: "dimas", headline: "Designer", bio: "Me", timeZone: "Asia/Jakarta", open: true });
  await db.insert(mentorTopics).values({ mentorId: "dimas", topicId: 1 });
  await db.insert(mentorAvailability).values({ mentorId: "dimas", day: 1, from: 600, to: 660 });
  await db.insert(courses).values({ title: "Color", authorId: "dimas", authorName: "dimas", level: "Beginner", topicId: 1 });
});

test("each step follows what is in the database, and all four make a mentor who can be booked", async () => {
  const now = async () => {
    const setup = await mentorSetup(rina);
    return [setup, isSetUp(setup)] as const;
  };
  expect(await now()).toEqual([none, false]);
  await db.insert(mentorProfiles).values({ memberId: "rina", headline: "Developer", bio: "Me", timeZone: "Asia/Jakarta" });
  expect(await now()).toEqual([{ ...none, page: true }, false]);
  await db.insert(mentorAvailability).values({ mentorId: "rina", day: 1, from: 600, to: 660 });
  expect(await now()).toEqual([{ ...none, page: true, hours: true }, false]);
  await db.update(mentorProfiles).set({ open: true }).where(eq(mentorProfiles.memberId, "rina"));
  expect(await now()).toEqual([{ ...none, page: true, hours: true, open: true }, false]);
  await db.insert(mentorTopics).values({ mentorId: "rina", topicId: 1 });
  expect(await now()).toEqual([{ ...none, page: true, topic: true, hours: true, open: true }, true]);
  // Every one of the four can be taken back.
  expect(isSetUp({ ...(await mentorSetup(rina)), open: false })).toBe(false);
  await db.delete(mentorAvailability).where(eq(mentorAvailability.mentorId, "rina"));
  expect((await now())[1]).toBe(false);
  await db.insert(courses).values({ title: "Draft", authorId: "rina", authorName: "rina", level: "Beginner", topicId: 1 });
  expect((await now())[0].course).toBe(true);
  expect(isSetUp(await mentorSetup(dimas))).toBe(true);
});

test("the list stays away once it is put away, only for who asked, and before there is a page", async () => {
  await hideSetup(rina);
  const [first] = await db.select({ at: members.setupHiddenAt }).from(members).where(eq(members.id, "rina"));
  await hideSetup(rina);
  expect(await db.select({ at: members.setupHiddenAt }).from(members).where(eq(members.id, "rina"))).toEqual([first]);
  expect(await mentorSetup(rina)).toEqual({ ...none, hidden: true });
  expect((await mentorSetup(dimas)).hidden).toBe(false);
});

test("it is for mentors only, and only from this site", async () => {
  await expect(mentorSetup(wulan)).rejects.toThrow(NotAllowed);
  const post = (who: Member | undefined, origin = "http://site.test") => {
    vi.mocked(currentMember).mockResolvedValue(who);
    return POST(new Request("http://site.test/api/my-mentorship/checklist/dismiss", { method: "POST", headers: { origin } }));
  };
  expect((await post(wulan)).status).toBe(403);
  expect((await post(undefined)).status).toBe(401);
  expect((await post(rina, "http://other.test")).status).toBe(403);
  expect((await mentorSetup(rina)).hidden).toBe(false);
  expect((await post(rina)).status).toBe(200);
  expect((await mentorSetup(rina)).hidden).toBe(true);
});

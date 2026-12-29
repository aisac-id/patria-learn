import { eq, sql } from "drizzle-orm";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { DELETE, PUT } from "../app/api/my-learning/mentors/[mentor]/route";
import { limits } from "../limits";
import { askedInside, useTestDatabase } from "./db/for-tests";
import { members, mentorProfiles, savedMentors } from "./db/schema";
import { currentMember } from "./member";
import type { Member } from "./permissions";
import { savedMentor, savedMentorsOf, saveMentor, unsaveMentor } from "./saved-mentors";

vi.mock("./settings", () => ({ settings: () => ({ SITE_ADDRESS: "http://site.test" }) }));
vi.mock("./member", () => ({ currentMember: vi.fn() }));

const member = (id: string, role: Member["role"] = "student"): Member => ({ id, name: id, image: null, role, isAdmin: false });
const [ana, budi, wulan, tono] = [member("ana", "mentor"), member("budi", "mentor"), member("wulan"), member("tono")];
const gone = { ok: false, why: "gone" };
let db: Awaited<ReturnType<typeof useTestDatabase>>;
beforeAll(async () => {
  db = await useTestDatabase();
}, 30_000);
beforeEach(async () => {
  vi.mocked(currentMember).mockResolvedValue(wulan);
  await db.execute(sql`truncate members, mentor_profiles, saved_mentors restart identity cascade`);
  await db.insert(members).values([ana, budi, wulan, tono].map(({ id, name, role }) => ({ id, name, role, email: `${id}@example.com` })));
  await db.insert(mentorProfiles).values([ana, budi].map(({ id }) => ({ memberId: id, headline: `I am ${id}`, bio: "Me", timeZone: "UTC", open: id === "budi" })));
});

test("a member saves a mentor, asks for a mail, takes that back, and forgets them. Nobody else changes", async () => {
  expect(await savedMentor(wulan, "ana")).toEqual({ saved: false, tellMe: false });
  expect(await saveMentor(wulan, "ana")).toEqual({ ok: true });
  expect(await savedMentor(wulan, "ana")).toEqual({ saved: true, tellMe: false });
  await saveMentor(wulan, "ana", { tellMe: true });
  // Saving again without a word about it leaves it.
  await saveMentor(wulan, "ana", {});
  expect(await savedMentor(wulan, "ana")).toEqual({ saved: true, tellMe: true });
  await saveMentor(wulan, "ana", { tellMe: false });
  expect(await savedMentor(wulan, "ana")).toEqual({ saved: true, tellMe: false });
  await saveMentor(tono, "ana", { tellMe: true });
  expect(await unsaveMentor(wulan, "ana")).toEqual({ ok: true });
  expect(await unsaveMentor(wulan, "ana")).toEqual({ ok: true });
  expect(await savedMentor(wulan, "ana")).toEqual({ saved: false, tellMe: false });
  expect(await savedMentor(tono, "ana")).toEqual({ saved: true, tellMe: true });
});

test("only someone else's page that everyone sees can be saved", async () => {
  expect(await saveMentor(wulan, "tono")).toEqual(gone);
  expect(await saveMentor(wulan, "nobody")).toEqual(gone);
  expect(await saveMentor(ana, "ana")).toEqual(gone);
  await db.update(mentorProfiles).set({ suspendedAt: new Date() }).where(eq(mentorProfiles.memberId, "ana"));
  expect(await saveMentor(wulan, "ana")).toEqual(gone);
  await db.update(members).set({ role: "student" }).where(eq(members.id, "budi"));
  expect(await saveMentor(wulan, "budi")).toEqual(gone);
  expect(await db.$count(savedMentors)).toBe(0);
  for (const wrong of [{ tellMe: "yes" }, "yes", []]) expect(await saveMentor(wulan, "ana", wrong)).toEqual({ ok: false, why: "invalid" });
});

test("the list has who is open first, and leaves out who has no page now, until they have one again", async () => {
  await saveMentor(wulan, "budi");
  await saveMentor(wulan, "ana");
  const names = async () => (await savedMentorsOf(wulan)).map(({ id, open }) => [id, open]);
  expect(await savedMentorsOf(wulan)).toEqual([
    { id: "budi", name: "budi", headline: "I am budi", open: true, topics: [], courseCount: 0 },
    { id: "ana", name: "ana", headline: "I am ana", open: false, topics: [], courseCount: 0 },
  ]);
  await db.update(mentorProfiles).set({ suspendedAt: new Date() }).where(eq(mentorProfiles.memberId, "budi"));
  expect(await names()).toEqual([["ana", false]]);
  await db.update(mentorProfiles).set({ suspendedAt: null });
  expect(await names()).toEqual([["budi", true], ["ana", false]]);
  expect(await savedMentorsOf(tono)).toEqual([]);
});

test("there is a most, and who is saved already doesn't count as one more", async () => {
  const many = Array.from({ length: limits.savedMentors - 1 }, (_, at) => `mentor-${at}`);
  await db.insert(members).values(many.map((id) => ({ id, name: id, email: `${id}@example.com`, role: "mentor" as const })));
  await db.insert(savedMentors).values(many.map((mentorId) => ({ memberId: "wulan", mentorId })));
  expect(await saveMentor(wulan, "ana")).toEqual({ ok: true });
  expect(await saveMentor(wulan, "budi")).toEqual({ ok: false, why: "too-many" });
  expect(await saveMentor(wulan, "ana", { tellMe: true })).toEqual({ ok: true });
  const asked = await askedInside(db, () => saveMentor(tono, "ana"));
  expect(asked[0]).toContain("for no key update");
});

test("the address takes it from this site and from who is signed in only", async () => {
  const send = (work: typeof PUT, { mentor = "ana", origin = "http://site.test", body = undefined as unknown } = {}) =>
    work(new Request(`http://site.test/api/my-learning/mentors/${mentor}`, { method: "PUT", headers: { Origin: origin }, body: body === undefined ? undefined : JSON.stringify(body) }), { params: Promise.resolve({ mentor }) });
  expect((await send(PUT, { origin: "http://other.test" })).status).toBe(403);
  vi.mocked(currentMember).mockResolvedValue(undefined);
  expect((await send(PUT)).status).toBe(401);
  expect(await db.$count(savedMentors)).toBe(0);
  vi.mocked(currentMember).mockResolvedValue(wulan);
  expect((await send(PUT, { mentor: "tono" })).status).toBe(404);
  expect((await send(PUT, { mentor: "wulan" })).status).toBe(404);
  expect((await send(PUT, { body: { tellMe: true } })).status).toBe(200);
  expect(await savedMentor(wulan, "ana")).toEqual({ saved: true, tellMe: true });
  expect((await send(DELETE)).status).toBe(200);
  expect(await db.$count(savedMentors)).toBe(0);
});

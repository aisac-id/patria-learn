import { eq, sql } from "drizzle-orm";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { DELETE } from "../app/api/account/route";
import { PUT } from "../app/api/account/settings/route";
import { limits } from "../limits";
import { countedOn, deleteAccount, mySettings, saveSettings, wantsMail } from "./account";
import { askedInside, useTestDatabase } from "./db/for-tests";
import { courses, groupSessions, images, memberInterests, members, mentorshipBookings, sessions, studentProfiles, topics, verifications } from "./db/schema";
import { finishFiles } from "./forget";
import { deleteFiles } from "./image-cleanup";
import { currentMember } from "./member";
import type { Member } from "./permissions";

vi.mock("./settings", () => ({ settings: () => ({ SITE_ADDRESS: "http://site.test" }) }));
vi.mock("./image-cleanup", () => ({ deleteFiles: vi.fn() }));
/** What was left for after the answer. */
let later: (() => Promise<unknown>)[] = [];
vi.mock("next/server", () => ({ after: (work: () => Promise<unknown>) => void later.push(work) }));
vi.mock("./member", () => ({ currentMember: vi.fn() }));

const member = (id: string): Member => ({ id, name: id, image: null, role: "student", isAdmin: false });
const [ana, budi] = [member("ana"), member("budi")];
let db: Awaited<ReturnType<typeof useTestDatabase>>;
beforeAll(async () => {
  db = await useTestDatabase();
}, 30_000);
beforeEach(async () => {
  later = [];
  vi.mocked(deleteFiles).mockReset().mockResolvedValue(0);
  vi.mocked(currentMember).mockResolvedValue(ana);
  await db.execute(sql`truncate members, topics, verifications restart identity cascade`);
  await db.insert(members).values([ana, budi].map(({ id, name }) => ({ id, name, email: `${id}@example.com` })));
  await db.insert(topics).values(Array.from({ length: 7 }, (_, at) => ({ name: `Topic ${at + 1}`, position: at, hidden: at === 6 })));
});

const written = { timeZone: "Asia/Jakarta", topics: [1, 2], roleNow: "CS student", goals: "A first job.\n\nAnd CSS.", github: "https://github.com/ana", linkedin: "", portfolio: "https://ana.example/work", wantsMail: false };
const input = (more: object = {}) => ({ ...written, revision: 0, save: "save-number-1", by: "hand", ...more });
const nothing = { timeZone: "", topics: [], roleNow: "", goals: "", github: "", linkedin: "", portfolio: "", wantsMail: true, revision: 0 };
const named = (ids: number[]) => ids.map((id) => ({ id, name: `Topic ${id}` }));

test("before the first save nothing is there, and mail is on", async () => {
  expect(await mySettings(ana)).toEqual(nothing);
  expect(await wantsMail(ana)).toBe(true);
  await saveSettings(ana, input());
  expect([await wantsMail(ana), await wantsMail(budi)]).toEqual([false, true]);
});

test("all of it is saved at once, clean, and only for who saved it", async () => {
  expect(await saveSettings(ana, input({ timeZone: "asia/jakarta", topics: [2, 1, 2], roleNow: "  CS   student ", goals: "A first job.\r\n\r\nAnd CSS. \n", github: " github.com/ana ", linkedin: "  " }))).toEqual({ ok: true, revision: 1 });
  expect(await mySettings(ana)).toEqual({ ...written, topics: named([1, 2]), revision: 1 });
  expect(await mySettings(budi)).toEqual(nothing);
  // Emptied again.
  expect(await saveSettings(ana, { ...input(nothing), revision: 1, save: "save-number-2" })).toEqual({ ok: true, revision: 2 });
  expect(await mySettings(ana)).toEqual({ ...nothing, revision: 2 });
  // Not an empty zone: a mail then goes by the other person's clocks.
  expect(await db.select({ timeZone: members.timeZone }).from(members).where(eq(members.id, "ana"))).toEqual([{ timeZone: null }]);
});

test("by the rules of saving: the same one twice is one, and an old page doesn't write over a newer one", async () => {
  await saveSettings(ana, input());
  expect(await saveSettings(ana, input())).toEqual({ ok: true, revision: 1 });
  expect(await saveSettings(ana, input({ save: "save-number-2", timeZone: "Asia/Tokyo", topics: [3], goals: "Other" }))).toEqual({ ok: false, why: "changed" });
  expect(await mySettings(ana)).toEqual({ ...written, topics: named([1, 2]), revision: 1 });
  const asked = await askedInside(db, () => saveSettings(ana, input({ revision: 1, save: "save-number-3" })));
  expect(asked[0]).toContain("for no key update");
});

test("what isn't a zone, a link or a topic on the list is refused, and nothing of it is saved", async () => {
  const wrong = [
    { timeZone: "Mars/Olympus" },
    ...["javascript:alert(1)", "not a link", `https://example.org/${"a".repeat(limits.link)}`].flatMap((link) => ["github", "linkedin", "portfolio"].map((name) => ({ [name]: link }))),
    { topics: [7] },
    { topics: [99] },
    { topics: [1, 2, 3, 4, 5, 6] },
    { roleNow: "a".repeat(limits.roleNow + 1) },
    { goals: "a".repeat(limits.goals + 1) },
    { wantsMail: "no" },
    { goals: undefined },
  ];
  for (const more of wrong) expect([more, await saveSettings(ana, input(more))]).toEqual([more, { ok: false, why: "invalid" }]);
  expect(await mySettings(ana)).toEqual(nothing);
  expect(await db.select().from(studentProfiles)).toEqual([]);
});

test("a topic that an admin hid stays with who had it, until they take it away", async () => {
  await db.insert(memberInterests).values({ memberId: "ana", topicId: 7 });
  expect((await mySettings(ana)).topics).toEqual(named([7]));
  expect(await saveSettings(ana, input({ topics: [7, 1] }))).toEqual({ ok: true, revision: 1 });
  expect((await mySettings(ana)).topics).toEqual(named([1, 7]));
  await saveSettings(ana, input({ topics: [1], revision: 1, save: "save-number-2" }));
  expect(await saveSettings(ana, input({ topics: [1, 7], revision: 2, save: "save-number-3" }))).toEqual({ ok: false, why: "invalid" });
});

test("the address saves it for the member who asks, and for nobody else", async () => {
  const send = (body: unknown, origin = "http://site.test") => PUT(new Request("http://site.test/api/account/settings", { method: "PUT", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify(body) }));
  expect((await send(input(), "http://other.test")).status).toBe(403);
  vi.mocked(currentMember).mockResolvedValue(undefined);
  expect((await send(input())).status).toBe(401);
  expect(await db.$count(studentProfiles)).toBe(0);
  vi.mocked(currentMember).mockResolvedValue(ana);
  // Someone else's number in it changes nothing.
  const answer = await send({ ...input(), memberId: "budi", id: "budi" });
  expect([answer.status, await answer.json()]).toEqual([200, { ok: true, revision: 1 }]);
  expect((await db.select({ id: studentProfiles.memberId }).from(studentProfiles)).map(({ id }) => id)).toEqual(["ana"]);
});

test("it goes with the member", async () => {
  await saveSettings(ana, input());
  await db.delete(members).where(eq(members.id, "ana"));
  expect(await db.$count(studentProfiles)).toBe(0);
});

const picture = (memberId: string, id = `${memberId}-picture`) => ({ id, memberId, bytes: 10, width: 1, height: 1 });
test("a member deletes their account with everything of theirs, is signed out everywhere, and nobody else loses anything", async () => {
  for (const { id } of [ana, budi]) {
    await db.insert(sessions).values(["phone", "laptop"].map((device) => ({ id: `${id}-${device}`, token: `${id}-${device}`, memberId: id, expiresAt: new Date("2099-01-01") })));
    await db.insert(images).values(picture(id));
    await db.insert(courses).values({ title: `By ${id}`, level: "Beginner", topicId: 1, authorId: id, authorName: id });
  }
  await saveSettings(ana, input());
  expect(await deleteAccount(ana, { typed: "delete" })).toEqual({ ok: true });
  const who = async () => [await db.select({ id: members.id }).from(members), await db.select({ id: sessions.memberId }).from(sessions), await db.select({ id: images.memberId }).from(images), await db.select({ id: courses.authorId }).from(courses), await db.select({ id: studentProfiles.memberId }).from(studentProfiles)].map((rows) => rows.map(({ id }) => id));
  expect(await who()).toEqual([["budi"], ["budi", "budi"], ["budi"], ["budi"], []]);
  // The files go once the page has its answer, and then the note about them, which holds their address.
  expect(vi.mocked(deleteFiles)).not.toHaveBeenCalled();
  expect((await db.select().from(verifications)).map(({ identifier }) => identifier)).toEqual(["forget-member:ana@example.com"]);
  for (const work of later) await work();
  expect(vi.mocked(deleteFiles).mock.calls).toEqual([[["ana-picture"]]]);
  expect(await db.select().from(verifications)).toEqual([]);
  // A second press that came too late has nothing left to do.
  later = [];
  expect(await deleteAccount(ana, { typed: "delete" })).toEqual({ ok: true });
  expect(later).toEqual([]);
});

test("files that couldn't be deleted are tried again by the nightly clean-up, of everyone", async () => {
  await db.insert(images).values([picture("ana"), picture("budi")]);
  vi.mocked(deleteFiles).mockResolvedValue(1);
  for (const who of [ana, budi]) await deleteAccount(who, { typed: "delete" });
  for (const work of later) await work();
  expect(await db.$count(verifications)).toBe(2);
  // Someone's sign-in that is under way isn't one of these.
  await db.insert(verifications).values({ id: "other", identifier: "state", value: "[]", expiresAt: new Date("2099-01-01") });
  vi.mocked(deleteFiles).mockReset().mockImplementation(async ([id]) => (id === "ana-picture" ? 1 : 0));
  expect(await finishFiles()).toBe(1);
  expect((await db.select().from(verifications)).map(({ identifier }) => identifier).sort()).toEqual(["forget-member:ana@example.com", "state"]);
});

test("without the word nothing is deleted, and the address takes it from this site and who is signed in only", async () => {
  for (const wrong of [undefined, {}, { typed: "" }, { typed: "yes" }, "delete"]) expect(await deleteAccount(ana, wrong)).toEqual({ ok: false, why: "invalid" });
  const send = (origin = "http://site.test") => DELETE(new Request("http://site.test/api/account", { method: "DELETE", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ typed: "delete", id: "budi" }) }));
  expect((await send("http://other.test")).status).toBe(403);
  vi.mocked(currentMember).mockResolvedValue(undefined);
  expect((await send()).status).toBe(401);
  expect(await db.$count(members)).toBe(2);
  vi.mocked(currentMember).mockResolvedValue(ana);
  expect((await send()).status).toBe(200);
  expect((await db.select().from(members)).map(({ id }) => id)).toEqual(["budi"]);
});

test("what others count on is what is ahead, on either side, and wasn't called off", async () => {
  const now = new Date("2027-01-10T00:00Z");
  const at = (hours: number) => ({ startsAt: new Date(+now + hours * 3_600_000), endsAt: new Date(+now + (hours + 1) * 3_600_000) });
  const one = (hours: number, more: Partial<typeof mentorshipBookings.$inferInsert> = {}) => ({ mentorId: "ana", studentId: "budi", purpose: "Mine", ...at(hours), ...more });
  await db.insert(mentorshipBookings).values([one(1), one(3, { status: "confirmed" }), one(5, { mentorId: "budi", studentId: "ana" }), one(7, { status: "cancelled" }), one(9, { status: "declined" }), one(-5, { status: "confirmed" })]);
  const many = (hours: number, more: Partial<typeof groupSessions.$inferInsert> = {}) => ({ mentorId: "ana", title: "Plans", description: "", capacity: 5, meetingUrl: "https://meet.example.org/a", ...at(hours), ...more });
  await db.insert(groupSessions).values([many(1), many(-5), many(3, { status: "cancelled" })]);
  expect(await countedOn(ana, now)).toEqual({ sessions: 3, group: 1 });
  expect(await countedOn(budi, now)).toEqual({ sessions: 3, group: 0 });
});

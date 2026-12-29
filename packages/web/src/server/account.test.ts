import { eq, sql } from "drizzle-orm";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { PUT } from "../app/api/account/settings/route";
import { limits } from "../limits";
import { mySettings, saveSettings } from "./account";
import { askedInside, useTestDatabase } from "./db/for-tests";
import { memberInterests, members, studentProfiles, topics } from "./db/schema";
import { currentMember } from "./member";
import type { Member } from "./permissions";

vi.mock("./settings", () => ({ settings: () => ({ SITE_ADDRESS: "http://site.test" }) }));
vi.mock("./member", () => ({ currentMember: vi.fn() }));

const member = (id: string): Member => ({ id, name: id, image: null, role: "student", isAdmin: false });
const [ana, budi] = [member("ana"), member("budi")];
let db: Awaited<ReturnType<typeof useTestDatabase>>;
beforeAll(async () => {
  db = await useTestDatabase();
}, 30_000);
beforeEach(async () => {
  vi.mocked(currentMember).mockResolvedValue(ana);
  await db.execute(sql`truncate members, topics restart identity cascade`);
  await db.insert(members).values([ana, budi].map(({ id, name }) => ({ id, name, email: `${id}@example.com` })));
  await db.insert(topics).values(Array.from({ length: 7 }, (_, at) => ({ name: `Topic ${at + 1}`, position: at, hidden: at === 6 })));
});

const written = { timeZone: "Asia/Jakarta", topics: [1, 2], roleNow: "CS student", goals: "A first job.\n\nAnd CSS.", github: "https://github.com/ana", linkedin: "", portfolio: "https://ana.example/work", wantsMail: false };
const input = (more: object = {}) => ({ ...written, revision: 0, save: "save-number-1", by: "hand", ...more });
const nothing = { timeZone: "", topics: [], roleNow: "", goals: "", github: "", linkedin: "", portfolio: "", wantsMail: true, revision: 0 };
const named = (ids: number[]) => ids.map((id) => ({ id, name: `Topic ${id}` }));

test("before the first save nothing is there, and mail is on", async () => {
  expect(await mySettings(ana)).toEqual(nothing);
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

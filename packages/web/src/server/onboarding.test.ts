import { eq, sql } from "drizzle-orm";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { POST } from "../app/api/onboarding/route";
import { limits } from "../limits";
import { askedInside, useTestDatabase } from "./db/for-tests";
import { memberInterests, members, topics } from "./db/schema";
import { currentMember } from "./member";
import { isNewHere, onboard } from "./onboarding";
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
  await db.execute(sql`truncate members, member_interests, topics restart identity cascade`);
  await db.insert(members).values([ana, budi].map(({ id, name }) => ({ id, name, email: `${id}@example.com` })));
  await db.insert(topics).values(Array.from({ length: 7 }, (_, at) => ({ name: `Topic ${at + 1}`, position: at, hidden: at === 6 })));
});
const kept = async (id = "ana") => {
  const [row] = await db.select().from(members).where(eq(members.id, id));
  const picked = await db.select({ id: memberInterests.topicId }).from(memberInterests).where(eq(memberInterests.memberId, id)).orderBy(memberInterests.topicId);
  return { at: row!.onboardedAt, timeZone: row!.timeZone, topics: picked.map((one) => one.id) };
};

test("what a new member answers is kept, and they aren't new any more. Nobody else changes", async () => {
  expect(await isNewHere(ana)).toBe(true);
  expect(await onboard(ana, { timeZone: "asia/jakarta", topics: [2, 1, 2] })).toEqual({ ok: true });
  expect(await kept()).toEqual({ at: expect.any(Date), timeZone: "Asia/Jakarta", topics: [1, 2] });
  expect(await isNewHere(ana)).toBe(false);
  expect(await isNewHere(budi)).toBe(true);
  expect(await kept("budi")).toEqual({ at: null, timeZone: null, topics: [] });
});

test("two answers at once go one after the other", async () => {
  const asked = await askedInside(db, () => onboard(ana, { topics: [1] }));
  expect(asked[0]).toContain("for no key update");
});

test("skipping keeps nothing, and loses nothing that was answered in another tab", async () => {
  expect(await onboard(budi, {})).toEqual({ ok: true });
  expect(await kept("budi")).toEqual({ at: expect.any(Date), timeZone: null, topics: [] });
  await onboard(ana, { timeZone: "Asia/Jakarta", topics: [1] });
  const before = await kept();
  expect(await onboard(ana, {})).toEqual({ ok: true });
  expect(await kept()).toEqual(before);
  // Without a topic picked, there are none.
  await onboard(ana, { topics: [] });
  expect(await kept()).toEqual({ ...before, topics: [] });
});

test.each([
  ["a zone that isn't one", { timeZone: "Asia/Atlantis", topics: [1] }],
  ["an offset", { timeZone: "+07:00" }],
  ["a hidden topic", { timeZone: "Asia/Jakarta", topics: [1, 7] }],
  ["a topic that isn't there", { topics: [99] }],
  ["too many topics", { topics: Array.from({ length: limits.interests + 1 }, (_, at) => at + 1) }],
  ["no object", "skip"],
])("%s is refused, and they are still new", async (_, input) => {
  expect(await onboard(ana, input)).toEqual({ ok: false, why: "invalid" });
  expect(await kept()).toEqual({ at: null, timeZone: null, topics: [] });
});

test("the address changes only who asks, and only from this site", async () => {
  const post = (origin: string) => POST(new Request("http://site.test/api/onboarding", { method: "POST", headers: { origin }, body: JSON.stringify({ topics: [3], memberId: "budi", role: "mentor" }) }));
  expect((await post("http://other.test")).status).toBe(403);
  expect(await isNewHere(ana)).toBe(true);
  expect((await post("http://site.test")).status).toBe(200);
  expect(await kept()).toMatchObject({ topics: [3] });
  expect(await isNewHere(budi)).toBe(true);
  expect((await db.select({ role: members.role }).from(members)).map(({ role }) => role)).toEqual(["student", "student"]);
  vi.mocked(currentMember).mockResolvedValue(undefined);
  expect((await post("http://site.test")).status).toBe(401);
});

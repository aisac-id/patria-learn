import { sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST } from "../app/api/mentorship/bookings/[booking]/review/route";
import { limits } from "../limits";
import { reviewTags } from "../review-tags";
import { adminReviews, hideReview } from "./admin";
import { mentorSessions, studentSessions } from "./booking-states";
import { useTestDatabase } from "./db/for-tests";
import { members, mentorProfiles, mentorshipBookings, mentorshipReviews } from "./db/schema";
import { currentMember } from "./member";
import { NotAllowed, type Member } from "./permissions";
import { reviewsOf, reviewsPerStep, writeReview } from "./reviews";

vi.mock("./settings", () => ({ settings: () => ({ SITE_ADDRESS: "http://site.test" }) }));
vi.mock("./member", () => ({ currentMember: vi.fn() }));

const member = (id: string, more: Partial<Member> = {}): Member => ({ id, name: id, image: null, role: "student", isAdmin: false, ...more });
const [ana, budi] = [member("ana", { role: "mentor" }), member("budi", { role: "mentor" })];
const [wulan, tono, sari] = [member("wulan"), member("tono"), member("sari", { isAdmin: true })];
const no = (why: string) => ({ ok: false, why });
const good = { comment: "My grid holds now.", tags: ["Encouraging", "Clear explanation"] as const };
const said = { comment: good.comment, tags: ["Clear explanation", "Encouraging"] };
let db: Awaited<ReturnType<typeof useTestDatabase>>;
beforeAll(async () => {
  db = await useTestDatabase();
}, 30_000);
let day = 0;
beforeEach(async () => {
  day = 0;
  await db.execute(sql`truncate members, mentor_profiles, mentorship_bookings, mentorship_reviews restart identity cascade`);
  await db.insert(members).values([ana, budi, wulan, tono, sari].map(({ id, name, role }) => ({ id, name, role, email: `${id}@example.com` })));
  await db.insert(mentorProfiles).values([ana, budi].map(({ id }) => ({ memberId: id, headline: "Developer", bio: "Me", timeZone: "UTC" })));
});
/** A session that took place, on a day of its own. */
async function put(more: Partial<typeof mentorshipBookings.$inferInsert> = {}) {
  const startsAt = new Date(Date.UTC(2026, 0, ++day, 12));
  return (await db.insert(mentorshipBookings).values({ mentorId: "ana", studentId: "wulan", startsAt, endsAt: new Date(+startsAt + 1_800_000), purpose: "My secret", status: "completed", ...more }).returning())[0]!.id;
}
const kept = () => db.select().from(mentorshipReviews);

describe("writing one", () => {
  test("the student of a session that took place says something, and everyone reads it with their name and nothing else", async () => {
    const id = await put();
    expect(await writeReview(wulan, id, { ...good, comment: "  My grid\r\nholds now. \n" })).toEqual({ ok: true });
    const { reviews, ...rest } = await reviewsOf("ana");
    expect(rest).toEqual({ completed: 1, total: 1, steps: 1 });
    expect(reviews).toEqual([{ id: 1, name: "wulan", comment: "My grid\nholds now.", tags: said.tags, at: expect.any(Date) }]);
    expect(await reviewsOf("budi")).toEqual({ completed: 0, reviews: [], total: 0, steps: 1 });
    for (const list of [await studentSessions(wulan), await mentorSessions(ana)]) expect(list.past.sessions[0]!.review).toEqual({ comment: "My grid\nholds now.", tags: said.tags, hiddenAt: null });
  });

  test("not about a session of someone else, also not as its mentor or an admin", async () => {
    const id = await put();
    for (const who of [tono, budi, sari]) expect(await writeReview(who, id, good)).toEqual(no("gone"));
    await expect(writeReview(ana, id, good)).rejects.toThrow(NotAllowed);
    expect(await writeReview(wulan, id + 1, good)).toEqual(no("gone"));
    expect(await kept()).toEqual([]);
  });

  test("only about one that is completed, and not about one they missed", async () => {
    for (const status of ["pending", "confirmed", "declined", "cancelled"] as const) expect(await writeReview(wulan, await put({ status }), good), status).toEqual(no("changed"));
    expect(await writeReview(wulan, await put({ status: "confirmed", missedAt: new Date() }), good)).toEqual(no("changed"));
    expect(await kept()).toEqual([]);
  });

  test("once: the same again is fine, and something else isn't kept, also at the same moment", async () => {
    const id = await put();
    const all = await Promise.all([writeReview(wulan, id, good), writeReview(wulan, id, { ...good, comment: "Something else" })]);
    expect(all.filter(({ ok }) => ok)).toHaveLength(1);
    const before = await kept();
    expect(before).toHaveLength(1);
    const { comment, tags } = before[0]!;
    expect(await writeReview(wulan, id, { comment, tags: tags as [] })).toEqual({ ok: true });
    expect(await writeReview(wulan, id, { comment, tags: [] })).toEqual(no("changed"));
    expect(await writeReview(wulan, id, { comment: "No, bad", tags: tags as [] })).toEqual(no("changed"));
    expect(await kept()).toEqual(before);
    expect(await writeReview(wulan, await put(), good)).toEqual({ ok: true });
  });

  test("a word or a click, not nothing, and only what there is to click", async () => {
    const id = await put();
    for (const input of [{ comment: "", tags: [] }, { comment: " \n\u200b", tags: [] }, { comment: "a".repeat(limits.review + 1), tags: [] }, { comment: "", tags: ["Terrible"] }, { comment: "", tags: [...reviewTags, "Encouraging"] }, { comment: "Good" }, null, "Good"])
      expect(await writeReview(wulan, id, input), JSON.stringify(input)?.slice(0, 60)).toEqual(no("invalid"));
    expect(await writeReview(wulan, id, { comment: "", tags: ["Encouraging"] })).toEqual({ ok: true });
  });

  test("the address asks for someone who is signed in, and for a number that can be one", async () => {
    const id = await put();
    const send = async (booking: string, origin = "http://site.test") => {
      const answer = await POST(new Request("http://site.test/api", { method: "POST", headers: { origin }, body: JSON.stringify(good) }), { params: Promise.resolve({ booking }) });
      return [answer.status, ((await answer.json()) as { why?: string }).why];
    };
    vi.mocked(currentMember).mockResolvedValue(undefined);
    expect(await send(String(id))).toEqual([401, "signed-out"]);
    vi.mocked(currentMember).mockResolvedValue(ana);
    expect(await send(String(id))).toEqual([403, "not-allowed"]);
    vi.mocked(currentMember).mockResolvedValue(wulan);
    expect(await send(String(id), "http://evil.example")).toEqual([403, "other-site"]);
    for (const number of ["0", "abc", "99999999999", "999"]) expect(await send(number)).toEqual([404, "gone"]);
    expect(await kept()).toEqual([]);
    expect(await send(String(id))).toEqual([200, undefined]);
  });
});

describe("reading them", () => {
  test("the newest first, a few more with each step, and only completed sessions are counted", async () => {
    for (let at = 0; at <= reviewsPerStep; at++) await writeReview(wulan, await put(), { comment: `Number ${at}`, tags: [] });
    await put({ status: "confirmed" });
    await put({ studentId: "tono" });
    await db.execute(sql`update mentorship_reviews set created_at = now() - make_interval(days => 100 - id)`);
    const first = await reviewsOf("ana");
    expect(first).toMatchObject({ completed: reviewsPerStep + 2, total: reviewsPerStep + 1, steps: 1 });
    expect(first.reviews.map(({ comment }) => comment)).toEqual(Array.from({ length: reviewsPerStep }, (_, at) => `Number ${reviewsPerStep - at}`));
    for (const steps of [2, 99]) expect(await reviewsOf("ana", steps)).toMatchObject({ steps: 2, reviews: { length: reviewsPerStep + 1 } });
    for (const steps of [0, -1, 1.5, Number.NaN]) expect((await reviewsOf("ana", steps)).steps).toBe(1);
  });

  test("an admin hides one: it leaves the page, stays for its two people, and comes back as it was", async () => {
    await writeReview(wulan, await put(), good);
    await writeReview(tono, await put({ studentId: "tono" }), { comment: "Buy my coins", tags: [] });
    expect(await hideReview(sari, 2, true)).toBe(true);
    expect(await reviewsOf("ana")).toMatchObject({ completed: 2, total: 1, reviews: [{ name: "wulan" }] });
    expect((await mentorSessions(ana)).past.sessions.map(({ review }) => review!.hiddenAt)).toEqual([expect.any(Date), null]);
    const [, { hiddenAt }] = (await kept()).sort((a, b) => a.id - b.id) as [unknown, { hiddenAt: Date }];
    expect(await hideReview(sari, 2, true)).toBe(true);
    expect((await kept()).find(({ id }) => id === 2)!.hiddenAt).toEqual(hiddenAt);
    // Hidden, it still is the one they wrote.
    expect(await writeReview(tono, 2, { comment: "Buy my coins again", tags: [] })).toEqual(no("changed"));
    expect(await hideReview(sari, 2, false)).toBe(true);
    expect(await reviewsOf("ana")).toMatchObject({ total: 2 });
    expect(await hideReview(sari, 3, true)).toBe(false);
  });

  test("an admin finds them all by a name or a word, the hidden ones too, with a link only to a page that is shown", async () => {
    await writeReview(wulan, await put(), good);
    await writeReview(tono, await put({ studentId: "tono", mentorId: "budi" }), { comment: "Buy my coins", tags: [] });
    await hideReview(sari, 2, true);
    await db.execute(sql`update mentor_profiles set suspended_at = now() where member_id = 'budi'`);
    const found = async (search = "") => (await adminReviews(sari, { search })).reviews.map(({ id }) => id);
    expect((await adminReviews(sari)).reviews).toEqual([
      { id: 2, comment: "Buy my coins", tags: [], at: expect.any(Date), hiddenAt: expect.any(Date), name: "tono", mentor: { id: "budi", name: "budi" }, shown: false },
      { id: 1, ...said, at: expect.any(Date), hiddenAt: null, name: "wulan", mentor: { id: "ana", name: "ana" }, shown: true },
    ]);
    expect([await found("COINS"), await found("ana grid"), await found("budi"), await found("wulan"), await found("example.com"), await found("secret"), await found("%")]).toEqual([[2], [1], [2], [1], [], [], []]);
  });
});

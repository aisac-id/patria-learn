import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { limits } from "../limits";
import { endPause, pausedMembers } from "./admin";
import { changeBooking } from "./booking-states";
import { askingFor, createBooking } from "./bookings";
import { useTestDatabase } from "./db/for-tests";
import { members, mentorAvailability, mentorProfiles, mentorshipBookings } from "./db/schema";
import type { Member } from "./permissions";

vi.mock("./settings", () => ({ settings: () => ({ SITE_ADDRESS: "http://site.test" }) }));

const member = (id: string, more: Partial<Member> = {}): Member => ({ id, name: id, image: null, role: "student", isAdmin: false, ...more });
const [ana, wulan, tono, sari] = [member("ana", { role: "mentor" }), member("wulan"), member("tono"), member("sari", { isAdmin: true })];
const now = new Date("2027-01-20T09:00Z");
const [hour, day] = [3_600_000, 86_400_000];
const later = (time: number) => new Date(+now + time);
let db: Awaited<ReturnType<typeof useTestDatabase>>;
beforeAll(async () => {
  db = await useTestDatabase();
  vi.useFakeTimers({ toFake: ["Date"], now });
}, 30_000);
afterAll(() => void vi.useRealTimers());
beforeEach(async () => {
  vi.setSystemTime(now);
  await db.execute(sql`truncate members, mentor_profiles, mentor_availability, mentorship_bookings restart identity cascade`);
  await db.insert(members).values([ana, wulan, tono, sari].map(({ id, name, role }) => ({ id, name, role, email: `${id}@example.com` })));
  await db.insert(mentorProfiles).values({ memberId: "ana", headline: "Developer", bio: "Me", timeZone: "UTC", noticeHours: 1, daysAhead: 60, open: true });
  await db.insert(mentorAvailability).values(Array.from({ length: 7 }, (_, weekday) => ({ mentorId: "ana", day: weekday, from: 0, to: 1440 })));
});

/** A session that is over: when it was, and when the mentor said that nobody came. */
const missed = async (was: number, said: number | null = was + hour, more: Partial<typeof mentorshipBookings.$inferInsert> = {}) =>
  (await db.insert(mentorshipBookings).values({ mentorId: "ana", studentId: "wulan", startsAt: later(was), endsAt: later(was + hour / 2), purpose: "Mine", status: "confirmed", missedAt: said === null ? null : later(said), ...more }).returning())[0]!;
/** Asks for the first time of the day after tomorrow. */
function ask(student: Member) {
  const free = Math.ceil(Date.now() / day) * day + day;
  return createBooking(student, { mentor: "ana", startsAt: new Date(free).toISOString(), endsAt: new Date(free + hour / 2).toISOString(), purpose: "Mine" });
}
const no = { ok: false, why: "paused" };

test("one missed session does nothing, and the second stops new ones for 7 days from when the mentor said so", async () => {
  await missed(-20 * day);
  expect(await askingFor(wulan, "ana")).toMatchObject({ pausedUntil: undefined });
  expect(await ask(wulan)).toMatchObject({ ok: true });
  await missed(-3 * day, -2 * day);
  expect(await askingFor(wulan, "ana")).toMatchObject({ pausedUntil: later(5 * day), full: false });
  // Another time than the one from before, which would be the same request again.
  await db.delete(mentorshipBookings).where(sql`${mentorshipBookings.missedAt} is null`);
  expect(await ask(wulan)).toEqual(no);
  expect(await db.$count(mentorshipBookings)).toBe(2);
  vi.setSystemTime(later(5 * day - 1));
  expect(await ask(wulan)).toEqual(no);
  vi.setSystemTime(later(5 * day));
  expect(await askingFor(wulan, "ana")).toMatchObject({ pausedUntil: undefined });
  expect(await ask(wulan)).toMatchObject({ ok: true });
});

test("only their own missed sessions of the last 30 days count", async () => {
  await missed(-1 * day);
  await missed(-limits.missedWithinDays * day, -1 * hour);
  await missed(-4 * day, null);
  await missed(-5 * day, null, { status: "completed" });
  await missed(-6 * day, -5 * day, { studentId: "tono" });
  // An older version of the site completed it, and doesn't know that it was marked.
  await missed(-7 * day, -1 * day, { status: "completed" });
  expect(await ask(wulan)).toMatchObject({ ok: true });
  expect(await pausedMembers(sari)).toEqual([]);
  // A moment before, the first of them was one of the last 30 days.
  vi.setSystemTime(later(-1));
  expect(await pausedMembers(sari)).toEqual([{ id: "wulan", name: "wulan", missed: 2, until: later(7 * day - hour) }]);
});

test("what they asked for before stays, also the same request again, and can still be confirmed", async () => {
  const asked = await ask(wulan);
  await missed(-2 * day);
  await missed(-1 * day);
  expect(await ask(wulan)).toEqual(asked);
  expect((await askingFor(wulan, "ana"))!.sessions).toHaveLength(1);
  expect(await changeBooking(ana, (asked as { id: number }).id, { to: "confirmed", link: "https://meet.example.org/ana", note: "", revision: 0, save: "a-first-yes", by: "hand" })).toEqual({ ok: true });
});

test("when the mentor says it was a mistake, they can ask again at once", async () => {
  await missed(-2 * day);
  const { id } = await missed(-1 * day);
  expect(await ask(wulan)).toEqual(no);
  expect(await changeBooking(ana, id, { to: "completed", revision: 0, save: "a-correction", by: "hand" })).toEqual({ ok: true });
  expect(await ask(wulan)).toMatchObject({ ok: true });
});

test("an admin sees who can't ask, not with whom it was, and lets them ask again", async () => {
  await missed(-3 * day);
  await missed(-2 * day);
  for (const was of [-9, -8, -7]) await missed(was * day, -1 * day, { studentId: "tono" });
  expect(await pausedMembers(sari)).toEqual([
    { id: "tono", name: "tono", missed: 3, until: later(6 * day) },
    { id: "wulan", name: "wulan", missed: 2, until: later(5 * day + hour) },
  ]);
  expect(await endPause(sari, "wulan")).toBe(true);
  expect((await pausedMembers(sari)).map(({ id }) => id)).toEqual(["tono"]);
  expect(await ask(wulan)).toMatchObject({ ok: true });
  expect(await db.$count(mentorshipBookings, eq(mentorshipBookings.studentId, "wulan"))).toBe(3);
  expect(await endPause(sari, "nobody")).toBe(false);

  // What comes after that counts again, from none.
  await db.delete(mentorshipBookings).where(sql`${mentorshipBookings.missedAt} is null`);
  vi.setSystemTime(later(day));
  await missed(hour, 2 * hour);
  expect(await pausedMembers(sari)).toHaveLength(1);
  await missed(3 * hour, 4 * hour);
  expect(await pausedMembers(sari)).toHaveLength(2);
});

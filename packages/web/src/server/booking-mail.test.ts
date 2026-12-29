import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { limits } from "../limits";
import { moveBooking } from "./booking-moves";
import { changeBooking } from "./booking-states";
import { wordsFor } from "./booking-words";
import { createBooking } from "./bookings";
import { useTestDatabase } from "./db/for-tests";
import { members, mentorAvailability, mentorProfiles, mentorshipBookings, studentProfiles } from "./db/schema";
import { sendMail } from "./mail";
import type { Member } from "./permissions";
import { settings } from "./settings";

vi.mock("./settings", () => ({ settings: vi.fn() }));
vi.mock("./mail", async (original) => ({ ...(await original<typeof import("./mail")>()), sendMail: vi.fn() }));
/** What was left for after the answer. */
let later: (() => Promise<void>)[] = [];
vi.mock("next/server", () => ({ after: (work: () => Promise<void>) => void later.push(work) }));

const member = (id: string, role: Member["role"]): Member => ({ id, name: `${id} "the" <b>`, image: null, role, isAdmin: false });
const [rina, wulan] = [member("rina", "mentor"), member("wulan", "student")];
const now = new Date("2027-01-10T00:00Z");
let db: Awaited<ReturnType<typeof useTestDatabase>>;
beforeAll(async () => {
  db = await useTestDatabase();
  vi.useFakeTimers({ toFake: ["Date"], now });
}, 30_000);
afterAll(() => void vi.useRealTimers());
beforeEach(async () => {
  later = [];
  vi.mocked(sendMail).mockReset();
  vi.mocked(settings).mockReturnValue({ SITE_ADDRESS: "https://learn.example.org", SMTP_HOST: "smtp.example.org" } as ReturnType<typeof settings>);
  await db.execute(sql`truncate members, mentor_profiles, mentor_availability, mentorship_bookings restart identity cascade`);
  await db.insert(members).values([rina, wulan].map(({ id, name, role }) => ({ id, name, role, email: `${id}@example.com` })));
  await db.insert(mentorProfiles).values({ memberId: "rina", headline: "Developer", bio: "Me", timeZone: "Asia/Jakarta", noticeHours: 1, daysAhead: 14, open: true });
  await db.insert(mentorAvailability).values({ mentorId: "rina", day: 3, from: 19 * 60, to: 21 * 60 });
});
/** Runs what was left, and gives the mails that went out. */
async function sent() {
  for (const work of later.splice(0)) await work();
  return vi.mocked(sendMail).mock.calls.splice(0).map(([mail]) => mail);
}
const secret = { purpose: "My secret purpose", note: "My secret note", reason: "My secret reason" };
const ask = () => createBooking(wulan, { mentor: "rina", startsAt: "2027-01-14T12:00:00Z", endsAt: "2027-01-14T12:30:00Z", purpose: secret.purpose });
const change = (who: Member, to: string, revision: number, more = {}) => changeBooking(who, 1, { to, revision, save: `save-of-${to}`, by: "hand", ...more });
const link = "https://meet.example.org/rina";

test("each step is told to the other person, once, and without what the two wrote", async () => {
  await ask();
  expect(vi.mocked(sendMail)).not.toHaveBeenCalled();
  const [asked, ...rest] = await sent();
  expect(rest).toEqual([]);
  expect(asked).toEqual({
    to: "rina@example.com",
    subject: 'wulan "the" <b> asks you for a session on Thursday, 14 January 2027',
    text: `Hello rina "the" <b>,

wulan "the" <b> asks you for a session on Thursday, 14 January 2027.

Thursday, 14 January 2027
19:00 to 19:30, as the clocks in Jakarta (UTC+7) show it

Read what it is about, and confirm or decline it:
https://learn.example.org/my-mentorship

The time is held until you answer, or until it starts.

--
Patria Learn sent this because of a session you have there. Answers to this mail aren't read.
`,
  });
  // The same request, and the same answer, once more: the first mail is enough.
  await ask();
  expect(await sent()).toEqual([]);
  for (const _ of [1, 2]) await change(rina, "confirmed", 0, { link, note: secret.note });
  const confirmed = await sent();
  expect(confirmed).toEqual([{ to: "wulan@example.com", subject: expect.stringContaining("confirmed your session on Thursday, 14 January 2027"), text: expect.stringContaining(`The call:\n${link}\n`) }]);
  await change(rina, "cancelled", 1, { reason: secret.reason });
  const cancelled = await sent();
  expect(cancelled).toEqual([{ to: "wulan@example.com", subject: expect.stringContaining("cancelled the session"), text: expect.stringContaining("https://learn.example.org/my-sessions") }]);
  expect(JSON.stringify([asked, confirmed, cancelled])).not.toMatch(/secret/);
});

test("a student reads the time of their own zone, when they gave one, and the mentor of theirs", async () => {
  await db.execute(sql`update members set time_zone = 'Asia/Tokyo'`);
  await ask();
  expect((await sent())[0]!.text).toContain("19:00 to 19:30, as the clocks in Jakarta (UTC+7) show it");
  await change(rina, "confirmed", 0, { link, note: "" });
  expect((await sent())[0]!.text).toContain("21:00 to 21:30, as the clocks in Tokyo (UTC+9) show it");
});

test("a student who cancels tells the mentor, and one who is declined is told", async () => {
  await ask();
  await sent();
  await change(wulan, "cancelled", 0, { reason: secret.reason });
  expect(await sent()).toEqual([{ to: "rina@example.com", subject: expect.stringMatching(/^wulan .* cancelled the session/), text: expect.stringContaining("/my-mentorship") }]);
  await db.execute(sql`update mentorship_bookings set status = 'pending', revision = 0, last_save = null`);
  await change(rina, "declined", 0, { note: secret.note });
  expect(await sent()).toEqual([{ to: "wulan@example.com", subject: expect.stringMatching(/^rina .* declined your session/), text: expect.not.stringContaining("secret") }]);
});

test("a new time is told to the other person, and so is their yes to it", async () => {
  await ask();
  await sent();
  const move = (who: Member, startsAt: string, revision: number, more = {}) => moveBooking(who, 1, { startsAt, revision, save: `move-from-${revision}`, by: "hand", ...more });
  for (const _ of [1, 2]) expect(await move(rina, "2027-01-14T12:45:00Z", 0, { link })).toEqual({ ok: true });
  const moved = await sent();
  expect(moved).toEqual([{ to: "wulan@example.com", subject: expect.stringMatching(/^rina .* moved your session to Thursday, 14 January 2027$/), text: expect.stringMatching(/19:45 to 20:15[^]*Say whether that suits you:\nhttps:\/\/learn.example.org\/my-sessions/) }]);
  // The link comes with the yes, not before.
  expect(moved[0]!.text).not.toContain(link);
  for (const _ of [1, 2]) await change(wulan, "agreed", 1);
  expect(await sent()).toEqual([{ to: "rina@example.com", subject: expect.stringMatching(/^wulan .* confirmed your session/), text: expect.stringContaining("https://learn.example.org/my-mentorship") }]);
  expect(await move(wulan, "2027-01-14T12:00:00Z", 2)).toEqual({ ok: true });
  expect(await sent()).toEqual([{ to: "rina@example.com", subject: expect.stringMatching(/^wulan .* moved your session/), text: expect.stringContaining("/my-mentorship") }]);
  await move(wulan, "2027-01-14T03:00:00Z", 3);
  expect(later).toEqual([]);
});

test("nothing is told about a no, about a session that is completed, or without a mail server", async () => {
  await ask();
  await sent();
  await change(rina, "confirmed", 7, { link, note: "" });
  await db.execute(sql`update mentorship_bookings set status = 'confirmed', starts_at = '2027-01-09T00:00Z'`);
  expect(await change(rina, "completed", 0)).toEqual({ ok: true });
  expect(later).toEqual([]);
  vi.mocked(settings).mockReturnValue({ SITE_ADDRESS: "https://learn.example.org", SMTP_HOST: "" } as ReturnType<typeof settings>);
  await db.delete(mentorshipBookings);
  expect(await ask()).toMatchObject({ ok: true });
  expect(later).toEqual([]);
});

test(`a student who asks and cancels again and again fills no inbox: ${limits.requestsMailedPerDay} requests a day are told`, async () => {
  const before = (createdAt: Date, count: number) => db.insert(mentorshipBookings).values(Array.from({ length: count }, () => ({ mentorId: "rina", studentId: "wulan", startsAt: now, endsAt: new Date(+now + 1), purpose: "x", status: "cancelled" as const, createdAt })));
  await before(new Date(+now - 25 * 3_600_000), 9);
  await before(now, limits.requestsMailedPerDay - 1);
  await ask();
  expect(await sent()).toHaveLength(1);
  await db.execute(sql`delete from mentorship_bookings where status = 'pending'`);
  await before(now, 1);
  await ask();
  expect(await sent()).toEqual([]);
});

test("a mail that fails changes nothing, and the note about it names nobody", async () => {
  const noted = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(sendMail).mockRejectedValue(Object.assign(new Error("550 no such person: rina@example.com"), { code: "EENVELOPE", responseCode: 550 }));
  expect(await ask()).toEqual({ ok: true, id: 1 });
  await sent();
  expect(noted.mock.calls).toEqual([["A mail about a session wasn't sent:", "EENVELOPE 550"]]);
  expect(await db.$count(mentorshipBookings)).toBe(1);
  noted.mockRestore();
});

test("the day and the time are the mentor's, also when the clocks change before it", () => {
  const session = { startsAt: new Date("2027-04-01T22:30Z"), endsAt: new Date("2027-04-01T23:15Z"), timeZone: "Europe/Berlin", link };
  const { subject, text } = wordsFor("confirmed", { by: "Rina", to: "Wulan", toMentor: false, session, site: "https://learn.example.org" });
  expect(subject).toBe("Rina confirmed your session on Friday, 2 April 2027");
  expect(text).toContain("Friday, 2 April 2027\n00:30 to 01:15, as the clocks in Berlin (UTC+2) show it");
});

test("who doesn't want mail gets none, and the other one still does", async () => {
  await db.insert(studentProfiles).values([{ memberId: "rina", wantsMail: false }, { memberId: "wulan" }]);
  await ask();
  expect(await sent()).toEqual([]);
  await change(rina, "confirmed", 0, { link, note: "" });
  expect((await sent()).map(({ to }) => to)).toEqual(["wulan@example.com"]);
  await db.update(studentProfiles).set({ wantsMail: sql`not ${studentProfiles.wantsMail}` });
  await change(rina, "cancelled", 1, { reason: "Ill" });
  expect(await sent()).toEqual([]);
  expect((await db.select().from(mentorshipBookings))[0]).toMatchObject({ status: "cancelled" });
});

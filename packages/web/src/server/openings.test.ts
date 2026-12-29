import { eq, sql } from "drizzle-orm";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { limits } from "../limits";
import { useTestDatabase } from "./db/for-tests";
import { members, mentorAvailability, mentorProfiles, mentorshipBookings, savedMentors, studentProfiles } from "./db/schema";
import { openMail } from "./mail";
import { tellOpenings } from "./openings";
import { settings } from "./settings";

vi.mock("./settings", () => ({ settings: vi.fn() }));
vi.mock("./mail", async (original) => ({ ...(await original<typeof import("./mail")>()), openMail: vi.fn() }));

/** A Monday. Rina gives an hour every Wednesday. */
const now = new Date("2027-01-11T00:00Z");
const day = 86_400_000;
const later = (days: number) => new Date(+now + days * day);
let db: Awaited<ReturnType<typeof useTestDatabase>>;
let mails: { to: string; subject: string; text: string }[] = [];
const send = vi.fn<(mail: (typeof mails)[number]) => Promise<void>>();
const close = vi.fn();
beforeAll(async () => {
  db = await useTestDatabase();
}, 30_000);
beforeEach(async () => {
  mails = [];
  close.mockClear();
  send.mockReset().mockImplementation(async (mail) => void mails.push(mail));
  vi.mocked(openMail).mockReset().mockResolvedValue({ send, close });
  vi.mocked(settings).mockReturnValue({ SITE_ADDRESS: "https://learn.example.org", SMTP_HOST: "smtp.example.org" } as ReturnType<typeof settings>);
  await db.execute(sql`truncate members, mentor_profiles, mentor_availability, mentorship_bookings, saved_mentors restart identity cascade`);
  await db.insert(members).values([{ id: "rina", role: "mentor" as const }, { id: "wulan" }, { id: "tono" }, { id: "sari" }].map((one) => ({ ...one, name: one.id, email: `${one.id}@example.com` })));
  await db.insert(mentorProfiles).values({ memberId: "rina", headline: "Developer", bio: "Me", timeZone: "UTC", sessionMinutes: 60, pauseMinutes: 0, noticeHours: 1, daysAhead: 7, open: true });
  await db.insert(mentorAvailability).values({ mentorId: "rina", day: 2, from: 19 * 60, to: 20 * 60 });
  await db.insert(savedMentors).values([{ memberId: "wulan", mentorId: "rina", tellMe: true }, { memberId: "tono", mentorId: "rina" }]);
});
const nobody = "Nobody waits for a mentor who has free times now.";
const set = (values: Partial<typeof mentorProfiles.$inferInsert>) => db.update(mentorProfiles).set(values);
const wish = (memberId = "wulan") => db.update(savedMentors).set({ tellMe: true }).where(eq(savedMentors.memberId, memberId));
const kept = async (memberId = "wulan") => (await db.select().from(savedMentors).where(eq(savedMentors.memberId, memberId)))[0]!;

test("who asked for it is told once that there are free times, and who only saved the mentor isn't", async () => {
  expect(await tellOpenings(now)).toBe("Told 1 member about free times.");
  expect(mails).toEqual([
    {
      to: "wulan@example.com",
      subject: "rina has free times for a session",
      text: `Hello wulan,

rina has free times for a session. Pick one here:
https://learn.example.org/mentors/rina#book

Others may be faster. If nothing is left, you can press “Tell me when there are free times” there again.

--
Patria Learn sent this once, because you asked for it there. Answers to this mail aren't read.
`,
    },
  ]);
  expect(await kept()).toMatchObject({ tellMe: false, toldAt: now });
  expect(close).toHaveBeenCalledOnce();
  expect(await tellOpenings(now)).toBe(nobody);
});

test("who waits for another mentor hears nothing, and goes on waiting", async () => {
  await db.insert(members).values({ id: "dewi", name: "dewi", email: "dewi@example.com", role: "mentor" });
  // Open, but without hours.
  await db.insert(mentorProfiles).values({ memberId: "dewi", headline: "Designer", bio: "Me", timeZone: "UTC", open: true });
  await db.insert(savedMentors).values({ memberId: "sari", mentorId: "dewi", tellMe: true });
  expect(await tellOpenings(now)).toBe("Told 1 member about free times.");
  expect(mails.map(({ to }) => to)).toEqual(["wulan@example.com"]);
  expect(await kept("sari")).toMatchObject({ tellMe: true, toldAt: null });
});

test("nobody is told while the mentor is closed, has no page or no free time, and then they are as soon as there is one", async () => {
  const quiet = async (at = now) => {
    expect(await tellOpenings(at)).toBe(nobody);
    expect(await kept()).toMatchObject({ tellMe: true, toldAt: null });
  };
  await set({ open: false });
  await quiet();
  await set({ open: true, suspendedAt: now });
  await quiet();
  await set({ suspendedAt: null });
  await db.update(members).set({ role: "student" }).where(eq(members.id, "rina"));
  await quiet();
  await db.update(members).set({ role: "mentor" }).where(eq(members.id, "rina"));
  // Someone has the only hour of the week.
  const startsAt = new Date("2027-01-13T19:00Z");
  await db.insert(mentorshipBookings).values({ mentorId: "rina", studentId: "sari", startsAt, endsAt: new Date(+startsAt + 3_600_000), purpose: "Mine", status: "confirmed" });
  await quiet();
  expect(openMail).not.toHaveBeenCalled();
  await db.update(mentorshipBookings).set({ status: "cancelled" });
  expect(await tellOpenings(now)).toBe("Told 1 member about free times.");
});

test("opening and closing again and again sends one mail in a week at most, also to who asks again each time", async () => {
  let sent = 0;
  for (let hour = 0; hour < 24 * limits.openingsQuietDays; hour += 4) {
    await set({ open: hour % 8 === 0 });
    await wish();
    await tellOpenings(new Date(+now + hour * 3_600_000));
    sent += mails.splice(0).length;
  }
  expect(sent).toBe(1);
  await set({ open: true });
  expect(await tellOpenings(later(limits.openingsQuietDays))).toBe(nobody);
  // The wish isn't lost: it waits until the week is over.
  expect(await tellOpenings(new Date(+later(limits.openingsQuietDays) + 1))).toBe("Told 1 member about free times.");
});

test("who wants no mail gets none, and keeps the wish", async () => {
  await db.insert(studentProfiles).values([{ memberId: "wulan", wantsMail: false }, { memberId: "tono" }]);
  expect(await tellOpenings(now)).toBe(nobody);
  await wish("tono");
  expect(await tellOpenings(now)).toBe("Told 1 member about free times.");
  expect(mails.map(({ to }) => to)).toEqual(["tono@example.com"]);
  expect(await kept()).toMatchObject({ tellMe: true, toldAt: null });
});

test("a mail server that is away changes nothing, and one refused mail doesn't stop the others", async () => {
  vi.mocked(openMail).mockRejectedValueOnce(Object.assign(new Error("wulan@example.com"), { code: "ECONNREFUSED" }));
  await expect(tellOpenings(now)).rejects.toThrow("The mail server can't be used now: ECONNREFUSED. Nobody was told");
  expect(await kept()).toMatchObject({ tellMe: true, toldAt: null });
  await wish("tono");
  send.mockRejectedValueOnce(Object.assign(new Error("tono@example.com"), { responseCode: 550 }));
  await expect(tellOpenings(now)).rejects.toThrow("Told 1 member about free times. The mail server refused 1: 550.");
  expect(mails).toHaveLength(1);
});

test("without a mail server it does nothing", async () => {
  vi.mocked(settings).mockReturnValue({ SITE_ADDRESS: "https://learn.example.org", SMTP_HOST: "" } as ReturnType<typeof settings>);
  expect(await tellOpenings(now)).toBe("");
  expect(await kept()).toMatchObject({ tellMe: true });
});

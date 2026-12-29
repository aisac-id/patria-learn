import { eq, sql } from "drizzle-orm";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { moveBooking } from "./booking-moves";
import { useTestDatabase } from "./db/for-tests";
import { members, mentorAvailability, mentorProfiles, mentorshipBookings, studentProfiles } from "./db/schema";
import { openMail } from "./mail";
import { sendReminders } from "./reminders";
import { settings } from "./settings";

vi.mock("./settings", () => ({ settings: vi.fn() }));
vi.mock("./mail", async (original) => ({ ...(await original<typeof import("./mail")>()), openMail: vi.fn() }));
vi.mock("next/server", () => ({ after: () => {} }));

const now = new Date("2027-01-14T00:00Z");
const [minute, hour] = [60_000, 3_600_000];
const link = "https://meet.example.org/rina";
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
  await db.execute(sql`truncate members, mentor_profiles, mentor_availability, mentorship_bookings restart identity cascade`);
  await db.insert(members).values([{ id: "rina", name: "Rina", role: "mentor" as const }, { id: "wulan", name: "Wulan", timeZone: "Asia/Tokyo" }].map((one) => ({ ...one, email: `${one.id}@example.com` })));
  await db.insert(mentorProfiles).values({ memberId: "rina", headline: "Developer", bio: "Me", timeZone: "Asia/Jakarta", noticeHours: 1, daysAhead: 14, open: true });
});
/** A session that starts this long after now. Its two agreed on it a week ago. */
const put = async (starts: number, more: Partial<typeof mentorshipBookings.$inferInsert> = {}) => {
  const startsAt = new Date(+now + starts);
  return (await db.insert(mentorshipBookings).values({ mentorId: "rina", studentId: "wulan", startsAt, endsAt: new Date(+startsAt + 30 * minute), purpose: "My secret purpose", mentorNote: "My secret note", status: "confirmed", meetingUrl: link, updatedAt: new Date(+now - 168 * hour), ...more }).returning())[0]!;
};
const stored = async (id: number) => (await db.select().from(mentorshipBookings).where(eq(mentorshipBookings.id, id)))[0]!;

test("both are reminded a day before, each in their own time zone, with the link and nothing of what they wrote", async () => {
  const { id, revision } = await put(24 * hour);
  expect(await sendReminders(now)).toBe("Sent 2 reminders.");
  expect(mails.map(({ to }) => to)).toEqual(["rina@example.com", "wulan@example.com"]);
  expect(mails[1]).toEqual({
    to: "wulan@example.com",
    subject: "Your session with Rina is on Friday, 15 January 2027 at 09:00",
    text: `Hello Wulan,

Your session with Rina is on Friday, 15 January 2027 at 09:00.

Friday, 15 January 2027
09:00 to 09:30, as the clocks in Tokyo (UTC+9) show it

The call:
${link}

If you can't come, move or cancel it now:
https://learn.example.org/my-sessions

--
Patria Learn sent this because of a session you have there. Answers to this mail aren't read.
`,
  });
  expect(mails[0]!.text).toMatch(/07:00 to 07:30, as the clocks in Jakarta[^]*learn.example.org\/my-mentorship/);
  expect(JSON.stringify(mails)).not.toMatch(/secret/);
  // The page that a mentor has open can still change it.
  expect(await stored(id)).toMatchObject({ remindedDayAt: now, remindedHourAt: null, revision });
  expect(close).toHaveBeenCalledOnce();
});

test("twice, or two at once, reminds nobody twice, and an hour before there is one more", async () => {
  await put(24 * hour);
  await Promise.all([sendReminders(now), sendReminders(now)]);
  expect(await sendReminders(new Date(+now + 10 * minute))).toBe("No session needs a reminder now.");
  expect(mails).toHaveLength(2);
  const later = new Date(+now + 23 * hour);
  expect([await sendReminders(later), await sendReminders(later)]).toEqual(["Sent 2 reminders.", "No session needs a reminder now."]);
  expect(mails).toHaveLength(4);
});

test.each([
  ["a minute more than a day", 24 * hour + minute, 0],
  ["a day", 24 * hour, 2],
  ["less, when the timer stood still", 2 * hour, 2],
  ["an hour", hour, 2],
  ["a minute", minute, 2],
  ["none, because it starts now", 0, 0],
  ["it is over", -hour, 0],
])("with %s to go", async (_, starts, amount) => {
  await put(starts);
  await sendReminders(now);
  expect(mails).toHaveLength(amount);
});

test("only a session that will take place", async () => {
  for (const status of ["pending", "declined", "cancelled", "completed"] as const) await put(24 * hour, { status });
  expect(await sendReminders(now)).toBe("No session needs a reminder now.");
  expect(openMail).not.toHaveBeenCalled();
});

test("who agreed on it less than that before has just read about it, and still gets the next one", async () => {
  const { id } = await put(20 * hour, { updatedAt: new Date(+now - 2 * hour) });
  expect(await sendReminders(now)).toBe("No session needs a reminder now.");
  expect(await stored(id)).toMatchObject({ remindedDayAt: null });
  expect(await sendReminders(new Date(+now + 19 * hour + minute))).toBe("Sent 2 reminders.");
});

test("a session that was moved is reminded of again", async () => {
  await db.insert(mentorAvailability).values(Array.from({ length: 7 }, (_, day) => ({ mentorId: "rina", day, from: 0, to: 1440 })));
  const from = new Date(Math.ceil(Date.now() / (24 * hour)) * 24 * hour + 41 * hour);
  const { id } = await put(0, { startsAt: from, endsAt: new Date(+from + 30 * minute), remindedDayAt: now, remindedHourAt: now });
  const startsAt = new Date(+from + 45 * minute).toISOString();
  expect(await moveBooking({ id: "wulan", name: "Wulan", image: null, role: "student", isAdmin: false }, id, { startsAt, revision: 0, save: "a-first-move", by: "hand" })).toEqual({ ok: true });
  expect(await stored(id)).toMatchObject({ remindedDayAt: null, remindedHourAt: null });
});

test("a mail server that is away or lets nobody in marks nothing, and the log has no address and no password", async () => {
  const { id } = await put(24 * hour);
  vi.mocked(openMail).mockRejectedValue(Object.assign(new Error("535 site@example.org may not, with password hush"), { code: "EAUTH", responseCode: 535 }));
  await expect(sendReminders(now)).rejects.toThrow(/^The mail server can't be used now: EAUTH 535\. No reminder was sent, and the next run tries again\.$/);
  expect(await stored(id)).toMatchObject({ remindedDayAt: null });
});

test("one that isn't taken doesn't stop the others, isn't sent again, and is counted without its address", async () => {
  await put(23 * hour);
  await put(24 * hour);
  send.mockRejectedValueOnce(Object.assign(new Error("550 no such person: rina@example.com"), { code: "EENVELOPE", responseCode: 550 }));
  await expect(sendReminders(now)).rejects.toThrow(/^Sent 3 reminders\. The mail server refused 1: EENVELOPE 550\.$/);
  expect(close).toHaveBeenCalledOnce();
  expect(await sendReminders(now)).toBe("No session needs a reminder now.");
});

test("without a mail server nothing is sent or marked", async () => {
  vi.mocked(settings).mockReturnValue({ SMTP_HOST: "" } as ReturnType<typeof settings>);
  const { id } = await put(24 * hour);
  expect(await sendReminders(now)).toBe("There is no mail server in the settings, so no reminders are sent.");
  expect(openMail).not.toHaveBeenCalled();
  expect(await stored(id)).toMatchObject({ remindedDayAt: null });
});

test("who doesn't want mail isn't reminded, and the session counts as reminded all the same", async () => {
  await db.insert(studentProfiles).values({ memberId: "wulan", wantsMail: false });
  const { id } = await put(24 * hour);
  expect(await sendReminders(now)).toBe("Sent 1 reminder.");
  expect(mails.map(({ to }) => to)).toEqual(["rina@example.com"]);
  expect((await stored(id)).remindedDayAt).toEqual(now);
  expect(await sendReminders(now)).toBe("No session needs a reminder now.");
});

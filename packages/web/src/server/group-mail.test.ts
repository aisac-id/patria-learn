import { sql } from "drizzle-orm";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { limits } from "../limits";
import { useTestDatabase } from "./db/for-tests";
import { groupSessions, members, mentorProfiles, studentProfiles } from "./db/schema";
import { changeGroupSession, endGroupSession, giveUpSeat, takeSeat } from "./group-sessions";
import { openMail } from "./mail";
import type { Member } from "./permissions";
import { settings } from "./settings";

vi.mock("./settings", () => ({ settings: vi.fn() }));
vi.mock("./mail", async (original) => ({ ...(await original<typeof import("./mail")>()), openMail: vi.fn() }));
/** What was left for after the answer. */
let later: (() => Promise<void>)[] = [];
vi.mock("next/server", () => ({ after: (work: () => Promise<void>) => void later.push(work) }));

const member = (id: string, role: Member["role"] = "student"): Member => ({ id, name: `${id} <b>`, image: null, role, isAdmin: false });
const [rina, wulan, tono, sari] = [member("rina", "mentor"), member("wulan"), member("tono"), member("sari")];
/** The 14th of January, at 19:00 in Jakarta, next year. */
const year = new Date().getUTCFullYear() + 1;
const startsAt = new Date(`${year}-01-14T12:00Z`);
const link = "https://meet.example.org/rina";
type Mail = Parameters<Awaited<ReturnType<typeof openMail>>["send"]>[0];
const send = vi.fn<(mail: Mail) => Promise<void>>();
const close = vi.fn();
let db: Awaited<ReturnType<typeof useTestDatabase>>;
beforeAll(async () => {
  db = await useTestDatabase();
}, 30_000);
beforeEach(async () => {
  // The day has to be near enough to plan.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(+startsAt - 10 * 86_400_000) });
  later = [];
  send.mockReset().mockResolvedValue(undefined);
  close.mockReset();
  vi.mocked(openMail).mockReset().mockResolvedValue({ send, close });
  vi.mocked(settings).mockReturnValue({ SITE_ADDRESS: "https://learn.example.org", SMTP_HOST: "smtp.example.org" } as ReturnType<typeof settings>);
  await db.execute(sql`truncate members, mentor_profiles, group_sessions restart identity cascade`);
  await db.insert(members).values([rina, wulan, tono, sari].map(({ id, name, role }) => ({ id, name, role, email: `${id}@example.com`, timeZone: id === "tono" ? "Asia/Tokyo" : null })));
  await db.insert(mentorProfiles).values({ memberId: "rina", headline: "Developer", bio: "Me", timeZone: "Asia/Jakarta" });
  await db.insert(groupSessions).values({ mentorId: "rina", title: "Reading a plan", description: "My secret description", startsAt, endsAt: new Date(+startsAt + 3_600_000), capacity: 5, meetingUrl: link });
});
/** Runs what was left, and gives the mails that went out. */
async function sent() {
  for (const work of later.splice(0)) await work();
  return send.mock.calls.splice(0).map(([mail]) => mail);
}
const to = async () => (await sent()).map((mail) => mail.to.replace("@example.com", ""));
/** Takes a seat a moment after the last one did. */
const sit = async (...all: Member[]) => {
  for (const who of all) {
    vi.setSystemTime(Date.now() + 1_000);
    await takeSeat(who, 1);
  }
};
let saves = 0;
const change = (revision: number, more: object = {}) =>
  changeGroupSession(rina, 1, { title: "Reading a plan", description: "Other words", startsAt: startsAt.toISOString(), endsAt: new Date(+startsAt + 3_600_000).toISOString(), capacity: 5, link, topic: null, course: null, revision, save: `save-number-${++saves}`, by: "hand", ...more });
const at = (hours: number) => ({ startsAt: new Date(+startsAt + hours * 3_600_000).toISOString(), endsAt: new Date(+startsAt + (hours + 1) * 3_600_000).toISOString() });

test("who takes a seat gets the time, on their own clocks, and the link", async () => {
  await takeSeat(tono, 1);
  expect(send).not.toHaveBeenCalled();
  const [mail, ...rest] = await sent();
  expect(rest).toEqual([]);
  const day = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "Asia/Tokyo" }).format(startsAt);
  expect(mail).toEqual({
    to: "tono@example.com",
    subject: `You have a seat in “Reading a plan” on ${day}, 14 January ${year}`,
    text: `Hello tono <b>,

You have a seat in “Reading a plan” on ${day}, 14 January ${year}.

${day}, 14 January ${year}
21:00 to 22:00, as the clocks in Tokyo (UTC+9) show it

rina <b> gives it. The call:
${link}

Add it to your calendar, or give your seat up for someone else:
https://learn.example.org/sessions/1-reading-a-plan

--
Patria Learn sent this because of a session you have there. Answers to this mail aren't read.
`,
  });
  expect(close).toHaveBeenCalledOnce();
  // Someone without a time zone reads the mentor's.
  await takeSeat(wulan, 1);
  expect((await sent())[0]!.text).toContain("19:00 to 20:00, as the clocks in Jakarta (UTC+7) show it");
});

test("a second press, and a seat taken again after giving it up, send nothing more", async () => {
  await takeSeat(tono, 1);
  await takeSeat(tono, 1);
  expect(await to()).toEqual(["tono"]);
  await giveUpSeat(tono, 1);
  await takeSeat(tono, 1);
  expect(await to()).toEqual([]);
});

test("a new time or link is told to who has a seat then, and other changes to nobody", async () => {
  expect(await change(0, at(1))).toEqual({ ok: true });
  expect(await to()).toEqual([]);
  await sit(wulan, tono, sari);
  await giveUpSeat(sari, 1);
  await sent();
  expect(await change(1, { ...at(1), title: "Plans", capacity: 4 })).toEqual({ ok: true });
  expect(await sent()).toEqual([]);
  expect(await change(2, { ...at(3), title: "Plans" })).toEqual({ ok: true });
  const mails = await sent();
  expect(mails.map((mail) => mail.to)).toEqual(["wulan@example.com", "tono@example.com"]);
  expect(mails[0]).toMatchObject({ subject: expect.stringMatching(/^rina <b> changed “Plans”: it is on /), text: expect.stringContaining("22:00 to 23:00") });
  expect(await change(3, { ...at(3), title: "Plans", link: `${link}/new` })).toEqual({ ok: true });
  expect((await sent()).map(({ text }) => text.includes(`${link}/new`))).toEqual([true, true]);
  expect(JSON.stringify(mails)).not.toMatch(/secret|Other words/);
});

test("once people have a seat, its time and link change only so often, and the rest still can", async () => {
  await change(0, at(1));
  await takeSeat(wulan, 1);
  for (let turn = 1; turn <= limits.groupMoves; turn++) expect(await change(turn, at(turn + 1))).toEqual({ ok: true });
  const next = limits.groupMoves + 1;
  expect(await change(next, at(9))).toEqual({ ok: false, why: "too-many" });
  expect(await change(next, { ...at(next), title: "Plans" })).toEqual({ ok: true });
  expect(await to()).toHaveLength(1 + limits.groupMoves);
  // With nobody there it can move again.
  await giveUpSeat(wulan, 1);
  expect(await change(next + 1, at(9))).toEqual({ ok: true });
});

test("calling it off is told to everyone with a seat, once and without the reason. That it took place isn't", async () => {
  await sit(wulan, tono);
  await sent();
  const off = { to: "cancelled", reason: "My secret reason", revision: 0, save: "save-to-call-off", by: "hand" };
  expect(await endGroupSession(rina, 1, off)).toEqual({ ok: true });
  expect(await endGroupSession(rina, 1, off)).toEqual({ ok: true });
  const mails = await sent();
  expect(mails.map((mail) => mail.to)).toEqual(["wulan@example.com", "tono@example.com"]);
  expect(mails[0]!.subject).toMatch(/^rina <b> called off “Reading a plan” on /);
  expect(mails[0]!.text).toContain("Read why:\nhttps://learn.example.org/sessions/1-reading-a-plan");
  expect(JSON.stringify(mails)).not.toContain("secret");
  await db.update(groupSessions).set({ status: "scheduled" });
  vi.setSystemTime(+startsAt + 1_000);
  expect(await endGroupSession(rina, 1, { to: "completed", revision: 1, save: "save-to-complete", by: "hand" })).toEqual({ ok: true });
  expect(await sent()).toEqual([]);
});

test("who wants no mail gets none, and one that is refused holds nobody up", async () => {
  await db.insert(studentProfiles).values([{ memberId: "wulan", wantsMail: false }, { memberId: "sari" }]);
  await sit(wulan, tono, sari);
  expect(await to()).toEqual(["tono", "sari"]);
  const said = vi.spyOn(console, "error").mockImplementation(() => {});
  send.mockRejectedValueOnce(Object.assign(new Error("tono@example.com is unknown"), { responseCode: 550 }));
  await change(0, at(1));
  expect(await to()).toEqual(["tono", "sari"]);
  expect(said.mock.calls).toEqual([["A mail about a group session wasn't sent:", "550"]]);
  // The mail server is away: the change stays.
  vi.mocked(openMail).mockRejectedValue(Object.assign(new Error("no"), { code: "ECONNREFUSED" }));
  expect(await change(1, at(2))).toEqual({ ok: true });
  expect(await sent()).toEqual([]);
  expect(said.mock.calls[1]).toEqual(["A mail about a group session wasn't sent:", "ECONNREFUSED"]);
  said.mockRestore();
});

test("without a mail server nothing is even tried", async () => {
  vi.mocked(settings).mockReturnValue({ SITE_ADDRESS: "https://learn.example.org", SMTP_HOST: "" } as ReturnType<typeof settings>);
  await takeSeat(tono, 1);
  expect(later).toEqual([]);
});

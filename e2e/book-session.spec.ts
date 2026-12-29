/** A student asks a mentor for a free time. It signs people in, so it runs in a throwaway stack only. */
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { inTestStack, isSound, run, showIn, signIn, signInAsNew, watchErrors } from "./helpers";

// MAY_CHANGE is for another copy of the site that may be thrown away, with sample-data.sql in it.
test.skip(!inTestStack && !process.env.MAY_CHANGE, "signs people in");
const errors = watchErrors();
/** Everyone in here is new, so no other test looks at them. */
const someone = (what: string) => `${what} ${Math.random().toString(36).slice(2, 8)}`;
const idOf = (name: string) => run(`SELECT id FROM members WHERE name = '${name}'`).trim();

/** A mentor who has time every day from 19:00 to 22:00 in Jakarta: free at 19:00, 19:45, 20:30 and 21:15. */
function newMentor(more = "true") {
  const name = someone("Mentor");
  const id = name.toLowerCase().replace(" ", "-");
  run(`INSERT INTO members (id, name, email, role) VALUES ('${id}', '${name}', '${id}@example.com', 'mentor');
    INSERT INTO mentor_profiles (member_id, headline, bio, languages, time_zone, booking_note, open_for_sessions, revision) VALUES ('${id}', 'Developer', 'Me', '{English}', 'Asia/Jakarta', 'Send a link to your code.', ${more}, 1);
    INSERT INTO mentor_availability (mentor_id, day_of_week, start_minute, end_minute) SELECT '${id}', day, 1140, 1320 FROM generate_series(0, 6) AS day`);
  return { id, name, path: `/mentors/${id}` };
}
const free = async (page: Page, id: string) => ((await (await page.request.get(`/api/mentors/${id}/slots`)).json()) as { slots: { startsAt: string; endsAt: string }[] }).slots;
/** Asks without the page, as fast as a request can be. */
async function ask(page: Page, mentor: string, slot: { startsAt: string; endsAt: string }) {
  const response = await page.request.post("/api/mentorship/bookings", { headers: { origin: new URL(page.url()).origin }, data: { mentor, ...slot, purpose: "My grid" } });
  return ((await response.json()) as { why?: string }).why ?? "booked";
}
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 2, name, exact: true });
const days = (page: Page) => page.getByRole("radiogroup", { name: /^Day in / }).getByRole("radio");
const times = (page: Page) => page.getByRole("radiogroup", { name: /^\w+day, / }).getByRole("radio");
const send = (page: Page) => page.getByRole("button", { name: "Ask for this time", exact: true });
const purpose = (page: Page) => page.getByRole("textbox", { name: "What would you like to talk about?" });
const sessions = (page: Page, mentor: string) => page.getByRole("list", { name: `Your sessions with ${mentor}` }).getByRole("listitem");

test("a visitor sees the free times in their own time zone, and comes back to them after signing in", async ({ browser }) => {
  const mentor = newMentor();
  const page = await (await browser.newContext({ timezoneId: "Asia/Tokyo" })).newPage();
  await page.goto(mentor.path);
  await expect(page.getByText(/^All times are in Tokyo \(UTC\+9\)\.$/)).toBeVisible();
  await expect(times(page)).toHaveText(["21:00", "21:45", "22:30", "23:15"]);
  // What the mentor wants a student to know is for members.
  await expect(page.getByText("Send a link to your code.")).toHaveCount(0);
  await page.getByRole("link", { name: "Sign in to ask for a session" }).click();
  await expect(page).toHaveURL(new RegExp(`/sign-in\\?next=${encodeURIComponent(mentor.path)}$`));
  await page.context().close();
});

test("without the page's script the times are the mentor's, and say so", async ({ browser }) => {
  const mentor = newMentor();
  const page = await (await browser.newContext({ javaScriptEnabled: false, timezoneId: "Asia/Tokyo" })).newPage();
  await page.goto(mentor.path);
  await expect(page.getByText(/^All times are in Jakarta \(UTC\+7\)\.$/)).toBeVisible();
  await expect(times(page).first()).toHaveText("19:00");
  await page.context().close();
});

test("a student asks for a time, and it is theirs from then on", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const mentor = newMentor();
  await signInAsNew(page, someone("Student"));
  await page.goto(mentor.path);
  await expect(page.getByText("Send a link to your code.")).toBeVisible();
  const before = await free(page, mentor.id);

  await send(page).click();
  await expect(page.getByText("Pick a time first.")).toBeVisible();
  await times(page).nth(1).click();
  await send(page).click();
  await expect(purpose(page)).toBeFocused();
  await expect(page.getByText("Say what you would like to talk about.")).toBeVisible();
  await purpose(page).fill("My grid breaks.\n\nOn a phone.");
  // What is typed isn't lost by a reload.
  await page.reload();
  await expect(purpose(page)).toHaveValue("My grid breaks.\n\nOn a phone.");
  await times(page).nth(1).click();
  const picked = (await times(page).nth(1).getAttribute("aria-label"))!;
  await send(page).click();

  await expect(heading(page, `Your sessions with ${mentor.name}`)).toBeFocused();
  await expect(sessions(page, mentor.name)).toHaveCount(1);
  await expect(sessions(page, mentor.name)).toContainText("Pending");
  await expect(sessions(page, mentor.name)).toContainText(picked);
  await expect(sessions(page, mentor.name)).toContainText("My grid breaks.");
  await expect(purpose(page)).toHaveValue("");
  await expect(times(page)).toHaveCount(3);
  await page.reload();
  await expect(sessions(page, mentor.name)).toHaveCount(1);
  await expect(purpose(page)).toHaveValue("");

  const visitor = await (await browser.newContext()).newPage();
  expect(await free(visitor, mentor.id)).toEqual(before.filter((_, at) => at !== 1));
  await visitor.goto(mentor.path);
  await expect(times(visitor)).toHaveCount(3);
  await expect(heading(visitor, `Your sessions with ${mentor.name}`)).toHaveCount(0);
  await visitor.context().close();
});

test("of two students at the same moment, one gets the time. One student at once gets three, and never two at a time", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const [first, second] = [newMentor(), newMentor()];
  const other = await (await browser.newContext()).newPage();
  await signInAsNew(page, someone("Student"));
  await signInAsNew(other, someone("Student"));
  const slots = await free(page, first.id);
  // Every time is another race. Each of them can win all three.
  for (const slot of slots.slice(0, 3)) {
    expect((await Promise.all([page, other, page, other].map((who) => ask(who, first.id, slot)))).filter((got) => got === "slot-taken")).toHaveLength(2);
    expect(run(`SELECT count(*) FROM mentorship_bookings WHERE mentor_id = '${first.id}' AND starts_at = '${slot.startsAt}'`).trim()).toBe("1");
  }

  const greedy = await (await browser.newContext()).newPage();
  const name = someone("Student");
  await signInAsNew(greedy, name);
  // The same time with two mentors, who don't wait for each other.
  expect((await Promise.all([ask(greedy, first.id, slots[4]!), ask(greedy, second.id, slots[4]!)])).sort()).toEqual(["booked", "own-session"]);
  const got = await Promise.all([5, 6, 7, 8, 9, 10].map((at) => ask(greedy, at % 2 ? first.id : second.id, slots[at]!)));
  expect(got.sort()).toEqual(["booked", "booked", ...Array(4).fill("too-many")]);
  await greedy.goto(first.path);
  await expect(greedy.getByText("You have 3 sessions ahead")).toBeVisible();
  await expect(send(greedy)).toHaveCount(0);
  await other.context().close();
  await greedy.context().close();
});

test("a time that someone else took meanwhile is said, and what was typed stays", async ({ page, browser }) => {
  const mentor = newMentor();
  await signInAsNew(page, someone("Student"));
  await page.goto(mentor.path);
  await times(page).first().click();
  await purpose(page).fill("My grid");
  const other = await (await browser.newContext()).newPage();
  await signInAsNew(other, someone("Student"));
  expect(await ask(other, mentor.id, (await free(other, mentor.id))[0]!)).toBe("booked");
  await send(page).click();
  await expect(page.getByText(`Not sent. ${mentor.name} can't at that time any more. Pick another one.`)).toBeVisible();
  await expect(times(page)).toHaveCount(3);
  await expect(purpose(page)).toHaveValue("My grid");
  await times(page).first().click();
  await send(page).click();
  await expect(sessions(page, mentor.name)).toHaveCount(1);
  // The browser says itself that an answer was a refusal.
  expect(errors.filter((text) => !text.includes("409"))).toEqual([]);
  await other.context().close();
});

test("a confirmed session has its link and a file for the calendar, only for its two people", async ({ page, browser }) => {
  const mentor = newMentor();
  const name = someone("Student");
  await signInAsNew(page, name);
  expect(await ask(page, mentor.id, (await free(page, mentor.id))[0]!)).toBe("booked");
  const id = run(`SELECT id FROM mentorship_bookings WHERE student_id = '${idOf(name)}'`).trim();
  const file = `/api/mentorship/bookings/${id}/calendar.ics`;
  expect((await page.request.get(file)).status()).toBe(404);
  run(`UPDATE mentorship_bookings SET status = 'confirmed', meeting_url = 'https://meet.example.org/room', revision = 1 WHERE id = ${id}`);
  await page.goto(mentor.path);
  await expect(sessions(page, mentor.name)).toContainText("Confirmed");
  await expect(page.getByRole("link", { name: /^Open the call/ })).toHaveAttribute("href", "https://meet.example.org/room");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: /^Add to calendar/ }).click()]);
  expect(download.suggestedFilename()).toBe(`session-${id}.ics`);
  const text = await readFile(await download.path(), "utf8");
  expect(text).toContain("STATUS:CONFIRMED\r\n");
  expect(text).not.toContain("example.com");

  const stranger = await (await browser.newContext()).newPage();
  expect((await stranger.request.get(file)).status()).toBe(404);
  await signInAsNew(stranger, someone("Student"));
  expect((await stranger.request.get(file)).status()).toBe(404);
  await stranger.context().close();
});

test("a mentor doesn't book themselves, and a closed one can't be booked", async ({ page }) => {
  const closed = newMentor("false");
  await signIn(page, "Rina", "/");
  await page.goto(closed.path);
  await expect(heading(page, "Courses")).toBeVisible();
  await expect(heading(page, "Book a session")).toHaveCount(0);
  await page.goto(`/mentors/${idOf("Rina")}`);
  await expect(page.getByRole("link", { name: "Change my page" })).toBeVisible();
  await expect(heading(page, "Book a session")).toHaveCount(0);
});

test("the page is sound in light, in dark and on a phone", async ({ page }) => {
  test.slow();
  await signIn(page, "Wulan", "/");
  // She asked Rina for a session, and has a confirmed one with Sekar.
  for (const [name, mode, width] of [["Rina", "light", 1280], ["Rina", "dark", 390], ["Sekar", "dark", 1280], ["Sekar", "light", 320]] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/mentors/${idOf(name)}`);
    await expect(sessions(page, name)).toHaveCount(1);
    // Rina offers several things, so one of them comes first.
    if (name === "Rina") await page.getByRole("radio", { name: "Code review, 30 minutes" }).click();
    await times(page).first().click();
    await showIn(page, mode);
    await isSound(page, errors);
  }
});

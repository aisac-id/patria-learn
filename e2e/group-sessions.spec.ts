/** A mentor plans a session for many, members take the seats, and it is called off. It signs people in, so it runs in a throwaway stack only. */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { giveRole, inTestStack, isSound, openAccountMenu, run, showIn, signInAsNew, watchErrors } from "./helpers";

// MAY_CHANGE is for another copy of the site that may be thrown away, with sample-data.sql in it.
test.skip(!inTestStack && !process.env.MAY_CHANGE, "signs people in");
const errors = watchErrors();
const list = (page: Page, name = "Group sessions") => page.getByRole("list", { name, exact: true }).locator(":scope > li");
const dialog = (page: Page) => page.getByRole("dialog");
const said = (page: Page, text: string) => expect(page.getByRole("status").filter({ hasText: text })).toBeVisible();
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

async function newcomer(browser: Browser, what: string, options = {}) {
  const page = await (await browser.newContext(options)).newPage();
  const name = `${what} ${Math.random().toString(36).slice(2, 8)}`;
  await signInAsNew(page, name);
  return { page, name };
}
/** Someone with a page as a mentor, whose clocks are Jakarta's. */
async function newMentor(browser: Browser) {
  const mentor = await newcomer(browser, "Mentor", { timezoneId: "Asia/Jakarta" });
  giveRole(mentor.name, "mentor");
  const id = run(`INSERT INTO mentor_profiles (member_id, headline, bio, time_zone, meeting_url, open_for_sessions) SELECT id, 'Backends', 'Me', 'Asia/Jakarta', 'https://meet.example.org/room', true FROM members WHERE name = '${mentor.name}' RETURNING member_id`).trim().split("\n")[0]!;
  // The page they are on was made before they were a mentor, and so was its menu.
  await mentor.page.reload();
  return { ...mentor, id };
}
const title = () => `Reading plans ${Math.random().toString(36).slice(2, 8)}`;
/** One that is planned already. */
const plan = (mentor: { id: string }, { called = title(), seats = 2, inHours = 72 } = {}) => {
  const id = run(`INSERT INTO group_sessions (mentor_id, title, description, starts_at, ends_at, capacity, meeting_url) VALUES ('${mentor.id}', '${called}', 'Bring one.', date_trunc('hour', now()) + interval '${inHours} hours', date_trunc('hour', now()) + interval '${inHours + 1} hours', ${seats}, 'https://meet.example.org/room') RETURNING id`).trim().split("\n")[0]!;
  return { id, called, path: `/sessions/${id}-${called.toLowerCase().replaceAll(" ", "-")}` };
};

test("a mentor plans one, someone takes a seat, and it is called off", async ({ browser }) => {
  test.setTimeout(120_000);
  const [mentor, student] = [await newMentor(browser), await newcomer(browser, "Student", { timezoneId: "Asia/Tokyo" })];
  const visitor = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  const called = title();
  await openAccountMenu(mentor.page);
  await mentor.page.getByRole("menuitem", { name: "My mentorship" }).click();
  await mentor.page.getByRole("navigation", { name: "Mentor pages" }).getByRole("link", { name: "Group sessions" }).click();
  await expect(mentor.page.getByText("You have not planned one yet")).toBeVisible();
  await isSound(mentor.page, errors);
  await mentor.page.getByRole("link", { name: "Plan a group session" }).click();
  await press(mentor.page, "Plan it");
  await expect(mentor.page.getByRole("textbox", { name: "Title" })).toBeFocused();
  await expect(mentor.page.getByText("Give it a title.")).toBeVisible();
  await isSound(mentor.page, errors);
  await mentor.page.getByRole("textbox", { name: "Title" }).fill(called);
  await mentor.page.getByRole("textbox", { name: "What is it about?" }).fill("Bring a <slow> query.\nWe read its plan.");
  await mentor.page.getByLabel("Day", { exact: true }).fill(inDays(5));
  // What is typed is still there after a look at another page.
  await mentor.page.reload();
  await expect(mentor.page.getByRole("textbox", { name: "Title" })).toHaveValue(called);
  await expect(mentor.page.getByLabel("Day", { exact: true })).toHaveValue(inDays(5));
  await mentor.page.getByLabel("Starts at").fill("19:00");
  await mentor.page.getByRole("spinbutton", { name: "Seats" }).fill("1");
  await expect(mentor.page.getByRole("textbox", { name: "Link to the call" })).toHaveValue("https://meet.example.org/room");
  await press(mentor.page, "Plan it");
  await expect(mentor.page.getByRole("heading", { level: 1, name: called })).toBeVisible();
  await expect(mentor.page.getByText("1 of 1 seat left")).toBeVisible();
  await isSound(mentor.page, errors);
  const path = new URL(mentor.page.url()).pathname;

  // A visitor reads all of it but the link, without the page's script.
  await visitor.goto("/sessions");
  await visitor.getByRole("link", { name: called }).click();
  await expect(visitor.getByText("Bring a <slow> query.")).toBeVisible();
  await expect(visitor.getByRole("link", { name: "Sign in to take a seat" })).toHaveAttribute("href", `/sign-in?next=${encodeURIComponent(path)}`);
  expect(await visitor.content()).not.toContain("meet.example.org");

  await student.page.goto(path);
  // Two hours later there.
  await expect(student.page.getByText("21:00 to 22:00, Tokyo (UTC+9)")).toBeVisible();
  await press(student.page, "Take a seat");
  await said(student.page, "You have a seat. The link to the call is on this page.");
  await expect(student.page.getByRole("link", { name: /^Open the call/ })).toHaveAttribute("href", "https://meet.example.org/room");
  const [file] = await Promise.all([student.page.waitForEvent("download"), student.page.getByRole("link", { name: /^Add to calendar/ }).click()]);
  expect(file.suggestedFilename()).toBe(`group-session-${path.split("/")[2]!.split("-")[0]}.ics`);
  await isSound(student.page, errors);
  await visitor.reload();
  await expect(visitor.getByText("The one seat is taken")).toBeVisible();
  await student.page.goto("/my-sessions");
  await expect(list(student.page)).toContainText([called]);
  await isSound(student.page, errors);

  await mentor.page.goto("/my-mentorship/group-sessions");
  await expect(list(mentor.page, "My group sessions")).toContainText([student.name]);
  await isSound(mentor.page, errors);
  await press(mentor.page, "Call off");
  await dialog(mentor.page).getByRole("textbox", { name: "Why?" }).fill("I am ill.");
  await isSound(mentor.page, errors);
  await dialog(mentor.page).getByRole("button", { name: "Call off" }).click();
  await said(mentor.page, `“${called}” is called off.`);
  await student.page.reload();
  await expect(list(student.page)).toContainText(["I am ill."]);
  await student.page.goto(path);
  await expect(student.page.getByText(`${mentor.name} called this session off: I am ill.`)).toBeVisible();
  await expect(student.page.getByRole("link", { name: /^Open the call/ })).toHaveCount(0);
  await visitor.goto("/sessions");
  await expect(visitor.getByRole("link", { name: called })).toHaveCount(0);
});

test("two press for the last seat at the same moment: one has it, and the other reads why not", async ({ browser }) => {
  const mentor = await newMentor(browser);
  const { path } = plan(mentor, { seats: 1 });
  const both = [await newcomer(browser, "One"), await newcomer(browser, "Two")];
  for (const { page } of both) await page.goto(path);
  await Promise.all(both.map(({ page }) => press(page, "Take a seat")));
  for (const { page } of both) await expect(page.getByRole("status").filter({ hasText: /^You have a seat|^Someone else was faster/ })).toBeVisible();
  // From what was said, because the buttons change a moment later.
  const has = await Promise.all(both.map(({ page }) => page.getByRole("status").filter({ hasText: /^You have a seat/ }).isVisible()));
  expect([...has].sort()).toEqual([false, true]);
  const [winner, other] = has[0] ? [both[0]!, both[1]!] : [both[1]!, both[0]!];
  await expect(other.page.getByText("When someone gives their seat up, you can take it here.")).toBeVisible();
  // It becomes free, and the other one takes it.
  await press(winner.page, "Give up my seat");
  await isSound(winner.page, errors);
  await press(winner.page, "Give it up");
  await said(winner.page, "You gave up your seat.");
  await other.page.reload();
  await press(other.page, "Take a seat");
  await said(other.page, "You have a seat.");
});

test("a mentor changes one, not over another session of theirs, and says that one took place", async ({ browser }) => {
  const mentor = await newMentor(browser);
  const [first, second] = [plan(mentor), plan(mentor, { inHours: 96 })];
  const over = plan(mentor, { inHours: -3 });
  const row = (called: string) => list(mentor.page, "My group sessions").filter({ hasText: called });
  await mentor.page.goto("/my-mentorship/group-sessions");
  await row(first.called).getByRole("link", { name: "Change" }).click();
  const [day, time] = run(`SELECT to_char(starts_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD,HH24:MI') FROM group_sessions WHERE id = ${second.id}`).trim().split(",") as [string, string];
  await mentor.page.getByLabel("Day", { exact: true }).fill(day);
  await mentor.page.getByLabel("Starts at").fill(time);
  await mentor.page.getByRole("spinbutton", { name: "Seats" }).fill("40");
  await press(mentor.page, "Save");
  await expect(mentor.page.getByText("Not saved. You have another session at that time.")).toBeVisible();
  await isSound(mentor.page, errors);
  await mentor.page.getByLabel("Day", { exact: true }).fill(inDays(9));
  await press(mentor.page, "Save");
  await expect(mentor.page.getByText("40 of 40 seats left")).toBeVisible();
  await mentor.page.goto("/my-mentorship/group-sessions");
  await row(over.called).getByRole("button", { name: "Mark as completed" }).click();
  await press(mentor.page, "Yes, it did");
  await said(mentor.page, `“${over.called}” is completed.`);
  await expect(row(over.called)).toContainText("Completed");
});

test("the list, a session and the form fit every width, in light and dark", async ({ browser }) => {
  test.setTimeout(180_000);
  const mentor = await newMentor(browser);
  const { path } = plan(mentor, { called: `${title()} ${"long ".repeat(12)}`.trim() });
  for (const address of ["/sessions", path, "/my-mentorship/group-sessions", "/my-mentorship/group-sessions/new"]) {
    await mentor.page.goto(address);
    for (const mode of ["light", "dark"] as const)
      for (const width of [320, 390, 768, 1024, 1280, 2048]) {
        await mentor.page.setViewportSize({ width, height: 800 });
        await showIn(mentor.page, mode);
        await isSound(mentor.page, errors);
      }
  }
});

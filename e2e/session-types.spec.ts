/** What a mentor offers, and a student who picks one of them before a time. It signs people in, so it runs in a throwaway stack only. */
import { expect, test, type Page } from "@playwright/test";
import { giveRole, inTestStack, isSound, run, showIn, signIn, signInAsNew, watchErrors } from "./helpers";

test.skip(!inTestStack && !process.env.MAY_CHANGE, "signs people in");
const errors = watchErrors();
/** Everyone in here is new, so no other test looks at them. */
const someone = (what: string) => `${what} ${Math.random().toString(36).slice(2, 8)}`;
const address = "/my-mentorship/session-types";
const title = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const field = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
const saved = (page: Page) => page.getByText("Saved.", { exact: true });
const names = (page: Page) => page.locator("form ol h2");
const offer = (page: Page) => page.getByRole("radiogroup", { name: "What would you like?" }).getByRole("radio");
const times = (page: Page) => page.getByRole("radiogroup", { name: /^\w+day, / }).getByRole("radio");
const stored = (id: string) => run(`SELECT id || ' ' || title || ' ' || duration_min FROM mentor_session_types WHERE mentor_id = '${id}' ORDER BY position`).trim().split("\n");

/** A new mentor who has time every day from 19:00 to 21:00 in Jakarta, on the page for what they offer. */
async function newMentor(page: Page) {
  const name = someone("Offers");
  await signInAsNew(page, name);
  giveRole(name, "mentor");
  const id = run(`SELECT id FROM members WHERE name = '${name}'`).trim();
  run(`INSERT INTO mentor_profiles (member_id, headline, bio, languages, time_zone, open_for_sessions, revision) VALUES ('${id}', 'Developer', 'Me', '{English}', 'Asia/Jakarta', true, 1);
    INSERT INTO mentor_availability (mentor_id, day_of_week, start_minute, end_minute) SELECT '${id}', day, 1140, 1260 FROM generate_series(0, 6) AS day`);
  await page.goto(address);
  await expect(title(page, "What I offer")).toBeVisible();
  return { id, name };
}
async function add(page: Page, name: string, minutes: string) {
  await press(page, "Add what you offer");
  await expect(field(page, "Name")).toBeFocused();
  await field(page, "Name").fill(name);
  await page.getByRole("combobox", { name: "Length" }).click();
  await page.getByRole("option", { name: minutes, exact: true }).click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
}

test("a mentor says what they offer, and a student picks one, then a time that is as long", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const mentor = await newMentor(page);
  await expect(page.getByText("Students see nothing to pick from now.", { exact: false })).toBeVisible();
  await add(page, "Quick question", "15 minutes");
  await add(page, "Code review", "60 minutes");
  await field(page, "What a student should write or bring").fill("Send the link to your code.");
  await press(page, "Save");
  await expect(saved(page)).toBeVisible();
  const [first, second] = stored(mentor.id);
  expect([first, second].map((one) => one!.replace(/^\d+ /, ""))).toEqual(["Quick question 15", "Code review 60"]);

  // A second save on the same page keeps the numbers, so a session that is booked by then keeps its name.
  await press(page, "Move Code review up");
  await expect(names(page)).toHaveText(["Code review", "Quick question"]);
  await expect(page.getByRole("button", { name: "Move Code review down" })).toBeFocused();
  await press(page, "Save");
  await expect.poll(() => stored(mentor.id)).toEqual([second, first]);
  await page.reload();
  await expect(names(page)).toHaveText(["Code review", "Quick question"]);

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`/mentors/${mentor.id}`);
  await expect(offer(visitor)).toHaveCount(2);
  await expect(times(visitor)).toHaveCount(0);
  await visitor.getByRole("radio", { name: "Quick question, 15 minutes" }).click();
  // 19:00 to 21:00 with a pause of 15 minutes.
  await expect(times(visitor)).toHaveCount(4);
  await visitor.getByRole("radio", { name: "Code review, 60 minutes" }).click();
  await expect(times(visitor)).toHaveCount(1);
  await expect(visitor.getByText("Send the link to your code.")).toHaveCount(0);

  await signInAsNew(visitor, someone("Student"));
  await visitor.goto(`/mentors/${mentor.id}`);
  await press(visitor, "Ask for this time");
  await expect(visitor.getByText("Pick what you would like first.")).toBeVisible();
  await expect(offer(visitor).first()).toBeFocused();
  await visitor.getByRole("radio", { name: "Code review, 60 minutes" }).click();
  await expect(visitor.getByText("Send the link to your code.")).toBeVisible();
  await times(visitor).first().click();
  await field(visitor, "What would you like to talk about?").fill("https://example.org/code");
  await press(visitor, "Ask for this time");
  const mine = visitor.getByRole("list", { name: `Your sessions with ${mentor.name}` }).getByRole("listitem");
  await expect(mine).toContainText("Code review");
  await visitor.goto("/my-sessions");
  await expect(visitor.getByRole("list", { name: "Sessions ahead" })).toContainText("Code review");
  expect(run(`SELECT (ends_at - starts_at)::text || ' ' || session_type_id FROM mentorship_bookings WHERE mentor_id = '${mentor.id}'`).trim()).toBe(`01:00:00 ${second!.split(" ")[0]}`);
  await visitor.context().close();
});

test("one that students can't pick, one that is gone meanwhile, and one without a name", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const mentor = await newMentor(page);
  run(`INSERT INTO mentor_session_types (mentor_id, title, duration_min, position) VALUES ('${mentor.id}', 'Pairing', 60, 0), ('${mentor.id}', 'CV', 30, 1)`);
  const student = await (await browser.newContext()).newPage();
  await signInAsNew(student, someone("Student"));
  await student.goto(`/mentors/${mentor.id}`);
  await student.getByRole("radio", { name: "Pairing, 60 minutes" }).click();
  await times(student).first().click();
  await field(student, "What would you like to talk about?").fill("My shop");

  await page.reload();
  await press(page, "Edit Pairing");
  await page.getByRole("checkbox", { name: "Students can pick it" }).click();
  await expect(page.getByText("60 minutes. Students don't see it")).toBeVisible();
  await press(page, "Add what you offer");
  await press(page, "Save");
  await expect(page.getByText("Give it a name.")).toBeVisible();
  await expect(field(page, "Name").last()).toBeFocused();
  await press(page, "Delete Without a name yet");
  await expect(page.getByRole("button", { name: "Add what you offer" })).toBeFocused();
  await press(page, "Save");
  await expect(saved(page)).toBeVisible();

  await press(student, "Ask for this time");
  await expect(student.getByText(`Not sent. ${mentor.name} doesn't offer that any more. Pick something else.`)).toBeVisible();
  // Only one is left, so there is nothing to pick, and what was typed is still there.
  await expect(offer(student)).toHaveCount(1);
  await expect(offer(student).first()).toBeChecked();
  await expect(field(student, "What would you like to talk about?")).toHaveValue("My shop");
  await times(student).first().click();
  await press(student, "Ask for this time");
  await expect(student.getByRole("list", { name: `Your sessions with ${mentor.name}` })).toContainText("CV");
  await student.context().close();
});

test("what isn't saved isn't lost, and a second tab never overwrites it", async ({ page }) => {
  const mentor = await newMentor(page);
  const other = await page.context().newPage();
  await other.goto(address);
  await add(page, "Code review", "30 minutes");
  await page.getByRole("navigation", { name: "Mentor pages" }).getByRole("link", { name: "My hours" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Leave" }).click();
  await expect(title(page, "My hours")).toBeVisible();
  await page.getByRole("navigation", { name: "Mentor pages" }).getByRole("link", { name: "What I offer" }).click();
  await page.getByRole("button", { name: "Use them" }).click();
  await expect(names(page)).toHaveText(["Code review"]);
  await press(page, "Save");
  await expect(saved(page)).toBeVisible();
  await add(other, "Older", "30 minutes");
  await press(other, "Save");
  await expect(other.getByText("This was changed somewhere else, maybe in another tab.").first()).toBeVisible();
  expect(stored(mentor.id).map((one) => one.replace(/^\d+ /, ""))).toEqual(["Code review 30"]);
});

test("the page is for mentors, and sound in light, in dark and on a phone", async ({ page }) => {
  test.slow();
  await page.goto(address);
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fmy-mentorship%2Fsession-types$/);
  await signIn(page, "Rina", address);
  await expect(names(page)).toHaveCount(4);
  await press(page, "Edit Code review");
  for (const [mode, width] of [["light", 1280], ["dark", 1280], ["light", 390], ["dark", 320]] as const) {
    await showIn(page, mode);
    await page.setViewportSize({ width, height: 844 });
    await isSound(page, errors);
  }
});

/** A student who didn't come: the mentor says so, a short break from asking, and an admin who ends it. It signs people in, so it runs in a throwaway stack only. */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { giveRole, inTestStack, isSound, run, showIn, signIn, signInAsNew, watchErrors } from "./helpers";

// MAY_CHANGE is for another copy of the site that may be thrown away, with sample-data.sql in it.
test.skip(!inTestStack && !process.env.MAY_CHANGE, "signs people in");
const errors = watchErrors();
const list = (page: Page, name: string) => page.getByRole("list", { name, exact: true }).getByRole("listitem");
const past = "Sessions that are past or called off";
const dialog = (page: Page) => page.locator("[role=dialog], [role=alertdialog]");
const said = (page: Page, text: string) => expect(page.getByRole("status").filter({ hasText: text })).toBeVisible();

/** Someone new in a browser of their own. */
async function newcomer(browser: Browser, what: string) {
  const page = await (await browser.newContext()).newPage();
  const name = `${what} ${Math.random().toString(36).slice(2, 8)}`;
  await signInAsNew(page, name);
  return { page, name, id: run(`SELECT id FROM members WHERE name = '${name}'`).trim() };
}
/** A mentor and a student with two sessions that are over. */
async function two(browser: Browser) {
  const [mentor, student] = [await newcomer(browser, "Mentor"), await newcomer(browser, "Student")];
  giveRole(mentor.name, "mentor");
  run(`INSERT INTO mentor_profiles (member_id, headline, bio, languages, time_zone, open_for_sessions, revision) VALUES ('${mentor.id}', 'Developer', 'Me', '{English}', 'Asia/Jakarta', true, 1);
    INSERT INTO mentor_topics (mentor_id, topic_id) SELECT '${mentor.id}', min(id) FROM topics;
    INSERT INTO mentor_availability (mentor_id, day_of_week, start_minute, end_minute) SELECT '${mentor.id}', day, 600, 660 FROM generate_series(0, 6) AS day;
    INSERT INTO mentorship_bookings (mentor_id, student_id, starts_at, ends_at, purpose, status)
      SELECT '${mentor.id}', '${student.id}', now() - ago, now() - ago + interval '30 minutes', purpose, 'confirmed' FROM (VALUES (interval '9 days', 'The first one'), (interval '2 days', 'The second one')) AS over (ago, purpose)`);
  return { mentor, student };
}

test("a mentor says twice that a student didn't come, the student can't ask for a few days, and an admin ends that", async ({ page: admin, browser }) => {
  test.setTimeout(120_000);
  const { mentor, student } = await two(browser);
  const rows = list(mentor.page, past);
  await mentor.page.goto("/my-mentorship");
  for (const purpose of ["The first one", "The second one"]) {
    await rows.filter({ hasText: purpose }).getByRole("button", { name: "Mark as missed" }).click();
    await expect(dialog(mentor.page)).toContainText(`Did ${student.name} not come?`);
    if (purpose === "The first one") await isSound(mentor.page, errors);
    await dialog(mentor.page).getByRole("button", { name: "They didn't come" }).click();
    await said(mentor.page, `The session with ${student.name} is marked as missed.`);
    await expect(rows.filter({ hasText: purpose })).toContainText("Missed");
  }
  await expect(mentor.page.getByRole("button", { name: "Mark as missed" })).toHaveCount(0);
  await isSound(mentor.page, errors);

  // The student reads what it means, on both pages.
  await student.page.goto("/my-sessions");
  await expect(list(student.page, past)).toContainText([`${mentor.name} marked it as missed`, "They can still change it."]);
  await isSound(student.page, errors);
  await student.page.goto(`/mentors/${mentor.id}`);
  const why = student.page.getByText(/^You can ask for a session again from \w+day, .* were marked as missed\./);
  for (const [mode, width] of [["light", 1280], ["dark", 390]] as const) {
    await showIn(student.page, mode);
    await student.page.setViewportSize({ width, height: 844 });
    await expect(why).toBeVisible();
    await isSound(student.page, errors);
  }
  await expect(student.page.getByRole("button", { name: "Ask for this time" })).toHaveCount(0);

  // An admin sees who it is, and nothing about the sessions.
  await signIn(admin, "Admin Sari");
  await admin.goto("/admin/mentors");
  const paused = list(admin, "Members who can't ask for sessions now").filter({ hasText: student.name });
  await expect(paused).toContainText("2 missed sessions · ends in 7 days");
  await expect(paused).not.toContainText(mentor.name);
  for (const text of ["The first one", "The second one"]) await expect(admin.getByText(text)).toHaveCount(0);
  await isSound(admin, errors);
  await paused.getByRole("button", { name: "Let them ask again" }).click();
  await said(admin, `${student.name} can ask for sessions again.`);
  await expect(paused).toHaveCount(0);

  await student.page.reload();
  await expect(student.page.getByRole("button", { name: "Ask for this time" })).toBeVisible();
  for (const { page } of [mentor, student]) await page.context().close();
});

test("a break that starts while the form is open is said instead of it, and ends when the mentor made a mistake", async ({ browser }) => {
  test.setTimeout(60_000);
  const { mentor, student } = await two(browser);
  await student.page.goto(`/mentors/${mentor.id}`);
  await student.page.getByRole("radiogroup", { name: /^\w+day, / }).getByRole("radio").first().click();
  await student.page.getByRole("textbox", { name: "What would you like to talk about?" }).fill("My query is slow.");
  run(`UPDATE mentorship_bookings SET no_show_at = now() WHERE student_id = '${student.id}'`);
  await student.page.getByRole("button", { name: "Ask for this time" }).click();
  await expect(student.page.getByText(/^You can ask for a session again from /)).toBeVisible();
  expect(run(`SELECT count(*) FROM mentorship_bookings WHERE student_id = '${student.id}'`).trim()).toBe("2");

  await mentor.page.goto("/my-mentorship");
  await list(mentor.page, past).filter({ hasText: "The second one" }).getByRole("button", { name: "Mark as completed" }).click();
  await dialog(mentor.page).getByRole("button", { name: "Yes, it did" }).click();
  await said(mentor.page, `The session with ${student.name} is completed.`);
  // What was typed is still in the tab.
  await student.page.reload();
  await expect(student.page.getByRole("textbox", { name: "What would you like to talk about?" })).toHaveValue("My query is slow.");
  for (const { page } of [mentor, student]) await page.context().close();
});

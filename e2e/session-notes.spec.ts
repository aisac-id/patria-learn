/** What a mentor writes down about a call, for both of its people. It signs people in, so it runs in a throwaway stack only. */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { giveRole, inTestStack, isSound, run, showIn, signInAsNew, watchErrors } from "./helpers";

// MAY_CHANGE is for another copy of the site that may be thrown away, with sample-data.sql in it.
test.skip(!inTestStack && !process.env.MAY_CHANGE, "signs people in");
const errors = watchErrors();
const past = (page: Page) => page.getByRole("list", { name: "Sessions that are past or called off" }).getByRole("listitem");
const dialog = (page: Page) => page.getByRole("dialog");
const field = (page: Page) => dialog(page).getByRole("textbox", { name: "What you talked about, and what comes next" });
const save = (page: Page) => dialog(page).getByRole("button", { name: "Save notes" }).click();
const said = (page: Page, text: string) => expect(page.getByRole("status").filter({ hasText: text })).toBeVisible();

async function newcomer(browser: Browser, what: string) {
  const page = await (await browser.newContext()).newPage();
  const name = `${what} ${Math.random().toString(36).slice(2, 8)}`;
  await signInAsNew(page, name);
  return { page, name, id: run(`SELECT id FROM members WHERE name = '${name}'`).trim() };
}
/** A mentor and a student, and a session of theirs from yesterday. */
async function two(browser: Browser) {
  const [mentor, student] = [await newcomer(browser, "Mentor"), await newcomer(browser, "Student")];
  giveRole(mentor.name, "mentor");
  const id = run(`INSERT INTO mentor_profiles (member_id, headline, bio, languages, time_zone, revision) VALUES ('${mentor.id}', 'Developer', 'Me', '{English}', 'Asia/Jakarta', 1);
    INSERT INTO mentorship_bookings (mentor_id, student_id, starts_at, ends_at, purpose, status) VALUES ('${mentor.id}', '${student.id}', now() - interval '1 day', now() - interval '23 hours', 'My grid', 'completed') RETURNING id`).match(/\d+/)![0];
  return { mentor, student, id };
}

test("a mentor writes down what they talked about, and the student reads it", async ({ browser }) => {
  test.setTimeout(60_000);
  const { mentor, student } = await two(browser);
  await mentor.page.goto("/my-mentorship");
  await mentor.page.getByRole("button", { name: "Write notes" }).click();
  await field(mentor.page).fill("<b>Areas</b> first.\n\nThen the gaps.");
  await isSound(mentor.page, errors);
  // Closed by mistake: it is still there.
  await mentor.page.keyboard.press("Escape");
  await expect(dialog(mentor.page)).toHaveCount(0);
  await mentor.page.reload();
  await mentor.page.getByRole("button", { name: "Write notes" }).click();
  await expect(dialog(mentor.page)).toContainText("What you typed before isn't saved yet.");
  await expect(field(mentor.page)).toHaveValue("<b>Areas</b> first.\n\nThen the gaps.");
  await save(mentor.page);
  await said(mentor.page, `The notes of the session with ${student.name} are saved.`);
  await expect(past(mentor.page)).toContainText("<b>Areas</b> first.");
  await mentor.page.getByRole("button", { name: "Change notes" }).click();
  await expect(dialog(mentor.page)).not.toContainText("isn't saved yet");

  await student.page.goto("/my-sessions");
  for (const [mode, width] of [["light", 1280], ["dark", 390]] as const) {
    await showIn(student.page, mode);
    await student.page.setViewportSize({ width, height: 844 });
    for (const text of ["Completed", "Notes of the session", "<b>Areas</b> first."]) await expect(past(student.page)).toContainText(text);
    await isSound(student.page, errors);
  }
  await expect(student.page.getByRole("button", { name: /notes/ })).toHaveCount(0);
  for (const { page } of [mentor, student]) await page.context().close();
});

test("notes that were changed in another tab aren't written over, and what was typed is still there", async ({ browser }) => {
  test.setTimeout(60_000);
  const { mentor, student, id } = await two(browser);
  await mentor.page.goto("/my-mentorship");
  await mentor.page.getByRole("button", { name: "Write notes" }).click();
  await field(mentor.page).fill("From this tab.");
  run(`UPDATE mentorship_bookings SET session_notes = 'From the other tab.', revision = revision + 1 WHERE id = ${id}`);
  await save(mentor.page);
  await said(mentor.page, "What you typed is still here: open them again.");
  await expect(past(mentor.page)).toContainText("From the other tab.");
  await mentor.page.getByRole("button", { name: "Change notes" }).click();
  await expect(field(mentor.page)).toHaveValue("From this tab.");
  await dialog(mentor.page).getByRole("button", { name: "Go back to what is saved" }).click();
  await expect(field(mentor.page)).toHaveValue("From the other tab.");
  await field(mentor.page).fill("Both.");
  await save(mentor.page);
  await said(mentor.page, "are saved.");
  await expect(past(mentor.page)).toContainText("Both.");
  for (const { page } of [mentor, student]) await page.context().close();
});

/** What a student says about a session, on the mentor's page, and an admin who hides it. It signs people in, so it runs in a throwaway stack only. */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { giveRole, inTestStack, isSound, run, showIn, signIn, signInAsNew, watchErrors } from "./helpers";

// MAY_CHANGE is for another copy of the site that may be thrown away, with sample-data.sql in it.
test.skip(!inTestStack && !process.env.MAY_CHANGE, "signs people in");
const errors = watchErrors();
const list = (page: Page, name: string) => page.getByRole("list", { name, exact: true }).locator(":scope > li");
const dialog = (page: Page) => page.getByRole("dialog");
const said = (page: Page, text: string) => expect(page.getByRole("status").filter({ hasText: text })).toBeVisible();

async function newcomer(browser: Browser, what: string) {
  const page = await (await browser.newContext()).newPage();
  const name = `${what} ${Math.random().toString(36).slice(2, 8)}`;
  await signInAsNew(page, name);
  return { page, name, id: run(`SELECT id FROM members WHERE name = '${name}'`).trim() };
}

test("a student writes a review, everyone reads it on the mentor's page, and an admin hides it and shows it again", async ({ page: admin, browser }) => {
  test.setTimeout(120_000);
  const [mentor, student] = [await newcomer(browser, "Mentor"), await newcomer(browser, "Student")];
  giveRole(mentor.name, "mentor");
  run(`INSERT INTO mentor_profiles (member_id, headline, bio, languages, time_zone, revision) VALUES ('${mentor.id}', 'Developer', 'Me', '{English}', 'Asia/Jakarta', 1);
    INSERT INTO mentorship_bookings (mentor_id, student_id, starts_at, ends_at, purpose, status)
      SELECT '${mentor.id}', '${student.id}', now() - ago, now() - ago + interval '30 minutes', 'My secret purpose', status FROM (VALUES (interval '2 days', 'completed'), (interval '1 day', 'confirmed')) AS over (ago, status)`);

  // Only the one that is completed can have one.
  await student.page.goto("/my-sessions");
  await expect(student.page.getByRole("button", { name: "Write a review" })).toHaveCount(1);
  await student.page.getByRole("button", { name: "Write a review" }).click();
  const publish = dialog(student.page).getByRole("button", { name: "Publish" });
  await publish.click();
  await expect(dialog(student.page).getByText("Pick what was good, or write something.")).toBeVisible();
  await isSound(student.page, errors);
  await dialog(student.page).getByRole("checkbox", { name: "Clear explanation" }).check();
  await dialog(student.page).getByRole("textbox", { name: "In your own words" }).fill("We read <my> query together.\nNow it is fast.");
  await publish.click();
  await said(student.page, `Thank you. Your review is on the page of ${mentor.name} now.`);
  await expect(student.page.getByRole("button", { name: "Write a review" })).toHaveCount(0);
  await expect(student.page.getByText("Your review", { exact: true })).toBeVisible();

  // Someone without an account reads it.
  const visitor = await (await browser.newContext()).newPage();
  const review = list(visitor, "What students say");
  for (const [mode, width] of [["light", 1280], ["dark", 1280], ["light", 320], ["light", 2048]] as const) {
    await visitor.setViewportSize({ width, height: 900 });
    await visitor.goto(`/mentors/${mentor.id}`);
    await showIn(visitor, mode);
    await expect(review).toHaveCount(1);
    for (const text of [student.name, "We read <my> query together.", "Clear explanation", "just now"]) await expect(review).toContainText(text);
    await expect(visitor.getByText("1 completed")).toBeVisible();
    await expect(visitor.getByText("My secret purpose")).toHaveCount(0);
    await isSound(visitor, errors);
  }

  // An admin hides it, and the page is as if it weren't there. Its two people still see it.
  await signIn(admin, "Admin Sari");
  await admin.goto("/admin");
  await admin.getByRole("navigation", { name: "Admin pages" }).getByRole("link", { name: "Reviews" }).click();
  await admin.getByRole("searchbox", { name: "Search reviews by a name or their words" }).fill(student.name);
  await admin.keyboard.press("Enter");
  const row = list(admin, "Reviews");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(`About ${mentor.name}`);
  await isSound(admin, errors);
  await row.getByRole("button", { name: "Hide" }).click();
  await said(admin, `The review by ${student.name} is hidden.`);
  await expect(row).toContainText("Hidden");
  await isSound(admin, errors);
  await visitor.reload();
  await expect(visitor.getByRole("heading", { name: "What students say" })).toHaveCount(0);
  await expect(visitor.getByText("1 completed")).toBeVisible();
  await student.page.reload();
  await expect(student.page.getByText("Your review, hidden by an admin")).toBeVisible();
  await expect(student.page.getByRole("button", { name: "Write a review" })).toHaveCount(0);
  await mentor.page.goto("/my-mentorship");
  await expect(mentor.page.getByText(`What ${student.name} wrote about it, hidden by an admin`)).toBeVisible();
  await row.getByRole("button", { name: "Show again" }).click();
  await said(admin, `Everyone can read the review by ${student.name} again.`);
  await visitor.reload();
  await expect(review).toHaveCount(1);
  for (const { page } of [mentor, student, { page: visitor }]) await page.context().close();
});

test("only admins read the list or hide something, and more reviews come with each step, also without the page's script", async ({ page, browser, baseURL }) => {
  test.setTimeout(60_000);
  const [mentor, student] = [await newcomer(browser, "Mentor"), await newcomer(browser, "Student")];
  giveRole(mentor.name, "mentor");
  run(`INSERT INTO mentor_profiles (member_id, headline, bio, languages, time_zone, revision) VALUES ('${mentor.id}', 'Developer', 'Me', '{English}', 'Asia/Jakarta', 1);
    WITH held AS (INSERT INTO mentorship_bookings (mentor_id, student_id, starts_at, ends_at, purpose, status)
      SELECT '${mentor.id}', '${student.id}', now() - make_interval(days => day), now() - make_interval(days => day) + interval '30 minutes', 'My grid', 'completed' FROM generate_series(1, 8) AS day RETURNING id, mentor_id, student_id)
    INSERT INTO mentorship_reviews (booking_id, mentor_id, student_id, comment) SELECT id, mentor_id, student_id, 'Number ' || row_number() OVER () FROM held`);
  expect((await mentor.page.goto("/admin/reviews"))!.status()).toBe(403);
  const id = run(`SELECT max(id) FROM mentorship_reviews WHERE mentor_id = '${mentor.id}'`).trim();
  for (const method of ["PUT", "DELETE"]) expect((await mentor.page.request.fetch(`/api/admin/reviews/${id}/hidden`, { method, headers: { origin: baseURL! } })).status()).toBe(403);
  await page.goto("/admin/reviews");
  await expect(page).toHaveURL(/\/sign-in/);

  const plain = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  await plain.goto(`/mentors/${mentor.id}`);
  await expect(list(plain, "What students say")).toHaveCount(6);
  await plain.getByRole("link", { name: "Show 2 more" }).click();
  await expect(list(plain, "What students say")).toHaveCount(8);
  await expect(plain.getByRole("link", { name: /^Show \d+ more$/ })).toHaveCount(0);
  for (const each of [mentor.page, student.page, plain]) await each.context().close();
});

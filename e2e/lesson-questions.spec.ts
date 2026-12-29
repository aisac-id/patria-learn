/** A reader asks under a lesson, its author answers, and everyone reads both. It signs people in, so it runs in a throwaway stack only. */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { giveRole, inTestStack, isSound, openAccountMenu, run, showIn, signIn, signInAsNew, watchErrors } from "./helpers";

// MAY_CHANGE is for another copy of the site that may be thrown away, with sample-data.sql in it.
test.skip(!inTestStack && !process.env.MAY_CHANGE, "signs people in");
const errors = watchErrors();
const rows = (page: Page, name = "Questions about this lesson") => page.getByRole("list", { name, exact: true }).locator(":scope > li");
const dialog = (page: Page) => page.getByRole("dialog");
const said = (page: Page, text: string) => expect(page.getByRole("status").filter({ hasText: text })).toBeVisible();
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();

async function newcomer(browser: Browser, what: string) {
  const page = await (await browser.newContext()).newPage();
  const name = `${what} ${Math.random().toString(36).slice(2, 8)}`;
  await signInAsNew(page, name);
  return { page, name };
}
/** A mentor with a published course of one lesson. Without a page as a mentor: they don't need one to answer. */
async function newAuthor(browser: Browser) {
  const author = await newcomer(browser, "Mentor");
  giveRole(author.name, "mentor");
  const [course, lesson] = run(`WITH author AS (SELECT id, name FROM members WHERE name = '${author.name}'),
    made AS (INSERT INTO courses (title, description, level, topic_id, author_id, author_name, status, published_at) SELECT 'Grid basics', 'x', 'Beginner', (SELECT min(id) FROM topics), id, name, 'published', now() FROM author RETURNING id),
    part AS (INSERT INTO chapters (course_id, title, position) SELECT id, 'One', 0 FROM made RETURNING id),
    words AS (INSERT INTO lessons (chapter_id, title, position, body) SELECT id, 'Areas', 0, '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Read me"}]}]}' FROM part RETURNING id)
    SELECT made.id || ',' || words.id FROM made, words`)
    .trim()
    .split(",") as [string, string];
  return { ...author, course, lesson, path: `/courses/${course}-grid-basics/${lesson}-areas` };
}

test("a reader asks, only the two see it, the author answers, and then everyone reads both", async ({ browser }) => {
  test.setTimeout(120_000);
  const [author, reader] = [await newAuthor(browser), await newcomer(browser, "Reader")];
  const visitor = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  await visitor.goto(author.path);
  await expect(visitor.getByRole("link", { name: "Ask a question" })).toHaveAttribute("href", `/sign-in?next=${encodeURIComponent(author.path)}`);
  // Their author can't ask themselves, and nobody asked anything yet.
  await author.page.goto(author.path);
  await expect(author.page.getByRole("heading", { level: 1, name: "Areas" })).toBeVisible();
  await expect(author.page.getByText("Stuck on this lesson?")).toHaveCount(0);

  await reader.page.goto(author.path);
  await press(reader.page, "Ask a question");
  await press(reader.page, "Send");
  await expect(dialog(reader.page).getByText("Write something first.")).toBeVisible();
  await dialog(reader.page).getByRole("textbox", { name: "Your question" }).fill("Can <one> area\nhold two cards?");
  await isSound(reader.page, errors);
  // What is typed is still there after a look at the lesson.
  await reader.page.keyboard.press("Escape");
  await reader.page.reload();
  await press(reader.page, "Ask a question");
  await expect(dialog(reader.page).getByRole("textbox", { name: "Your question" })).toHaveValue("Can <one> area\nhold two cards?");
  await press(reader.page, "Send");
  await said(reader.page, `Sent. Until ${author.name} answers, only the two of you and the admins see it.`);
  await expect(rows(reader.page)).toContainText(["Waiting for an answer"]);
  await visitor.reload();
  await expect(rows(visitor)).toHaveCount(0);

  await author.page.reload();
  await openAccountMenu(author.page);
  await author.page.getByRole("menuitem", { name: "My mentorship, 1 waiting" }).click();
  await author.page.getByRole("navigation", { name: "Mentor pages" }).getByRole("link", { name: "Questions, 1 waiting" }).click();
  await expect(rows(author.page, "Questions from readers")).toContainText([`${reader.name}`]);
  await expect(author.page.getByRole("link", { name: "Areas, in Grid basics" })).toHaveAttribute("href", `${author.path}#questions`);
  await isSound(author.page, errors);
  await press(author.page, "Answer");
  await dialog(author.page).getByRole("textbox", { name: "Your answer" }).fill("Yes, with a grid in it.");
  await isSound(author.page, errors);
  await press(author.page, "Publish");
  await said(author.page, `Your answer to ${reader.name} is under the lesson now.`);
  await expect(author.page.getByRole("link", { name: "Questions", exact: true })).toBeVisible();
  await press(author.page, "Change answer");
  await expect(dialog(author.page).getByRole("textbox", { name: "Your answer" })).toHaveValue("Yes, with a grid in it.");
  await dialog(author.page).getByRole("textbox", { name: "Your answer" }).fill("Yes, with a flexbox in it.");
  await press(author.page, "Publish");
  await expect(rows(author.page, "Questions from readers")).toContainText(["flexbox"]);

  // Without an account and without the page's script.
  await visitor.reload();
  for (const text of [reader.name, "Can <one> area", `${author.name} answered`, "Yes, with a flexbox in it."]) await expect(rows(visitor)).toContainText([text]);
  await expect(rows(visitor).getByRole("button")).toHaveCount(0);
  await reader.page.goto("/my-learning");
  await reader.page.getByRole("navigation", { name: "My learning pages" }).getByRole("link", { name: "Questions" }).click();
  await expect(rows(reader.page, "My questions")).toContainText(["Yes, with a flexbox in it."]);
  await isSound(reader.page, errors);
  for (const [mode, width] of [["dark", 1280], ["light", 320]] as const) {
    await reader.page.setViewportSize({ width, height: 900 });
    await reader.page.goto(author.path);
    await showIn(reader.page, mode);
    await expect(rows(reader.page)).toHaveCount(1);
    await isSound(reader.page, errors);
  }
  // It leaves with the course.
  run(`UPDATE courses SET status = 'unpublished' WHERE id = ${author.course}`);
  expect((await visitor.goto(author.path))!.status()).toBe(404);
  await reader.page.goto("/my-learning/questions");
  await expect(reader.page.getByText("You have not asked anything yet")).toBeVisible();
  for (const { page } of [author, reader, { page: visitor }]) await page.context().close();
});

test("the author and an admin hide one, and someone takes their own back", async ({ page: admin, browser }) => {
  test.setTimeout(120_000);
  const [author, reader] = [await newAuthor(browser), await newcomer(browser, "Reader")];
  const stranger = await newcomer(browser, "Stranger");
  run(`INSERT INTO lesson_questions (lesson_id, author_id, body, answer_body, answered_at) SELECT ${author.lesson}, id, 'Something rude', 'No.', now() FROM members WHERE name = '${reader.name}';
    INSERT INTO lesson_questions (lesson_id, author_id, body) SELECT ${author.lesson}, id, 'Never mind' FROM members WHERE name = '${reader.name}'`);
  const rude = (page: Page) => rows(page).filter({ hasText: "Something rude" });

  await author.page.goto(author.path);
  await expect(rows(author.page)).toHaveCount(2);
  await rude(author.page).getByRole("button", { name: "Hide" }).click();
  await said(author.page, `Readers don't see the question of ${reader.name} any more.`);
  await stranger.page.goto(author.path);
  await expect(stranger.page.getByRole("button", { name: "Ask a question" })).toBeVisible();
  await expect(rows(stranger.page)).toHaveCount(0);
  await rude(author.page).getByRole("button", { name: "Show again" }).click();
  await said(author.page, `The question of ${reader.name} is back.`);
  await stranger.page.reload();
  await expect(rows(stranger.page)).toHaveCount(1);
  await expect(rows(stranger.page).getByRole("button")).toHaveCount(0);

  await signIn(admin, "Admin Sari");
  await admin.goto(author.path);
  await expect(rows(admin)).toHaveCount(2);
  await expect(admin.getByRole("button", { name: "Answer" })).toHaveCount(0);
  await rude(admin).getByRole("button", { name: "Hide" }).click();
  await said(admin, `Readers don't see the question of ${reader.name} any more.`);
  await isSound(admin, errors);
  await author.page.reload();
  await expect(rude(author.page)).toContainText("Hidden");
  await expect(rude(author.page).getByRole("button")).toHaveCount(0);

  await reader.page.goto(author.path);
  await expect(rude(reader.page)).toContainText("Hidden");
  await press(reader.page, "Take back");
  await said(reader.page, "Your question is gone.");
  await expect(rows(reader.page)).toHaveCount(1);
  for (const { page } of [author, reader, stranger]) await page.context().close();
});

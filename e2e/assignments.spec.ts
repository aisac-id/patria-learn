/** A mentor writes assignments for a course, and everyone reads them. It publishes a course, so it runs in a throwaway stack only. */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { courseId, giveRole, inTestStack, isSound, lessonId, run, showIn, signInAsNew, watchErrors } from "./helpers";

// MAY_CHANGE is for another copy of the site that may be thrown away, with sample-data.sql in it.
test.skip(!inTestStack && !process.env.MAY_CHANGE, "signs people in and publishes a course");
const errors = watchErrors();
const grid = "Responsive layouts with CSS Grid";
const practice = (page: Page) => page.getByRole("list", { name: "Practice", exact: true }).locator(":scope > li");
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();

/** Someone with a course of two chapters, each with a lesson. */
async function newAuthor(browser: Browser) {
  const page = await (await browser.newContext()).newPage();
  const name = `Author ${Math.random().toString(36).slice(2, 8)}`;
  await signInAsNew(page, name);
  giveRole(name, "mentor");
  await page.reload();
  const id = run(`INSERT INTO courses (title, description, level, topic_id, author_id, author_name, status, published_at) SELECT 'Course of ${name}', 'x', 'Beginner', (SELECT min(id) FROM topics), id, name, 'published', now() FROM members WHERE name = '${name}' RETURNING id`).trim().split("\n")[0]!;
  run(`WITH made AS (INSERT INTO chapters (course_id, title, position) VALUES (${id}, 'Rows', 0), (${id}, 'Areas', 1) RETURNING id, title) INSERT INTO lessons (chapter_id, title, position, body, empty) SELECT id, 'Lesson of ' || title, 0, '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Words."}]}]}', false FROM made`);
  return { page, name, id };
}

test("a mentor adds one, changes it and deletes it, and readers see each at once", async ({ browser }) => {
  test.setTimeout(120_000);
  const author = await newAuthor(browser);
  const reader = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  await author.page.goto(`/my-courses/${author.id}`);
  await author.page.getByRole("link", { name: "Add an assignment" }).click();
  await press(author.page, "Add it");
  await expect(author.page.getByRole("textbox", { name: "Title" })).toBeFocused();
  await expect(author.page.getByText("Give it a title.")).toBeVisible();
  await isSound(author.page, errors);
  await author.page.getByRole("textbox", { name: "Title" }).fill("A <small> card");
  await author.page.getByRole("textbox", { name: "What to do" }).fill("Build a card.\nIt has a title.");
  // What is typed is still there after a look at another page.
  await author.page.reload();
  await expect(author.page.getByRole("textbox", { name: "Title" })).toHaveValue("A <small> card");
  await author.page.getByRole("combobox", { name: "Where does it come?" }).click();
  await author.page.getByRole("option", { name: "After “Rows”" }).click();
  await press(author.page, "Add it");
  await expect(practice(author.page)).toContainText(["A <small> card"]);
  await expect(practice(author.page)).toContainText(["After the chapter “Rows”"]);
  await isSound(author.page, errors);

  // A visitor, without the page's script: on the course, after the last lesson of that chapter and not after the next.
  await reader.goto(`/courses/${author.id}`);
  await expect(practice(reader)).toHaveCount(1);
  await reader.getByRole("link", { name: "Lesson of Rows" }).first().click();
  await expect(practice(reader)).toHaveCount(1);
  await practice(reader).getByRole("link", { name: "A <small> card" }).click();
  await expect(reader.getByRole("heading", { level: 1, name: "A <small> card" })).toBeVisible();
  await expect(reader.getByText("Build a card.")).toBeVisible();
  await expect(reader.getByRole("link", { name: "Change this assignment" })).toHaveCount(0);
  const path = new URL(reader.url()).pathname;
  await reader.goto(`/courses/${author.id}`);
  await reader.getByRole("link", { name: "Lesson of Areas" }).first().click();
  await expect(practice(reader)).toHaveCount(0);

  // The author gets from there to the form. The old address leads to the new one.
  await author.page.goto(path);
  await author.page.getByRole("link", { name: "Change this assignment" }).click();
  await expect(author.page.getByRole("combobox", { name: "Where does it come?" })).toContainText("After “Rows”");
  await author.page.getByRole("textbox", { name: "Title" }).fill("A card");
  await press(author.page, "Save");
  await expect(practice(author.page).getByRole("link", { name: "A card" })).toBeVisible();
  await reader.goto(path);
  expect(new URL(reader.url()).pathname).toMatch(/-a-card$/);
  await expect(reader.getByRole("heading", { level: 1, name: "A card" })).toBeVisible();

  await practice(author.page).getByRole("button", { name: "Delete" }).click();
  await author.page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(author.page.getByRole("status").filter({ hasText: "“A card” is deleted." })).toBeVisible();
  await expect(practice(author.page)).toHaveCount(0);
  expect((await reader.goto(path))!.status()).toBe(404);
  expect(errors).toEqual([]);
});

test("someone else's assignment can't be changed, also not by its address", async ({ browser }) => {
  const [author, other] = [await newAuthor(browser), await newAuthor(browser)];
  const id = run(`INSERT INTO course_assignments (course_id, title, instructions, position) VALUES (${author.id}, 'Mine', 'Build it.', 0) RETURNING id`).trim().split("\n")[0]!;
  expect((await other.page.goto(`/my-courses/${author.id}/assignments/${id}`))!.status()).toBe(404);
  // Nor through a course of their own.
  expect((await other.page.goto(`/my-courses/${other.id}/assignments/${id}`))!.status()).toBe(404);
  await other.page.goto(`/my-courses/${other.id}`);
  const status = (method: string) => other.page.evaluate(async ([method, id]) => (await fetch(`/api/assignments/${id}`, { method, body: JSON.stringify({ title: "x", instructions: "x", chapter: null, revision: 0, save: "12345678", by: "hand" }) })).status, [method, id] as const);
  expect([await status("PUT"), await status("DELETE")]).toEqual([404, 404]);
  expect(run(`SELECT title FROM course_assignments WHERE id = ${id}`).trim()).toBe("Mine");
});

test("its page, and the list on a course and after a lesson, fit every width in light and dark", async ({ page }) => {
  test.setTimeout(120_000);
  const id = run(`SELECT id FROM course_assignments WHERE title = 'A page of cards' AND course_id = ${courseId(grid)}`).trim();
  for (const path of [`/courses/${courseId(grid)}/assignments/${id}`, `/courses/${courseId(grid)}/${lessonId(grid, "When to use flexbox")}`]) {
    await page.goto(path);
    for (const mode of ["light", "dark"] as const) {
      await showIn(page, mode);
      for (const width of [320, 768, 1280, 2048]) {
        await page.setViewportSize({ width, height: 900 });
        await isSound(page, errors);
      }
    }
  }
  await expect(practice(page)).toContainText(["A layout without media queries"]);
});

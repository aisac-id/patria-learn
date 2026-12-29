/** From a lesson to a session about it with its author. It signs people in, so it runs in a throwaway stack only. */
import { expect, test, type Page } from "@playwright/test";
import { giveRole, inTestStack, isSound, run, showIn, signInAsNew, watchErrors } from "./helpers";

// MAY_CHANGE is for another copy of the site that may be thrown away, with sample-data.sql in it.
test.skip(!inTestStack && !process.env.MAY_CHANGE, "signs people in");
const errors = watchErrors();
const someone = (what: string) => `${what} ${Math.random().toString(36).slice(2, 8)}`;
const book = (page: Page, mentor: string) => page.getByRole("link", { name: `Book a session with ${mentor} about this lesson` });
const about = (page: Page) => page.getByRole("combobox", { name: "Is it about a course?" });
const send = (page: Page) => page.getByRole("button", { name: "Ask for this time", exact: true });

test("a reader who is stuck asks the author about that lesson, and both see which one it is", async ({ page: author, browser }) => {
  test.setTimeout(120_000);
  const [mentor, student] = [someone("Mentor"), someone("Student")];
  await signInAsNew(author, mentor);
  giveRole(mentor, "mentor");
  const [id, course, lesson] = run(`WITH author AS (SELECT id, name FROM members WHERE name = '${mentor}'),
    made AS (INSERT INTO courses (title, description, level, topic_id, author_id, author_name, status, published_at) SELECT 'Grid <basics>', 'x', 'Beginner', (SELECT min(id) FROM topics), id, name, 'published', now() FROM author RETURNING id),
    part AS (INSERT INTO chapters (course_id, title, position) SELECT id, 'One', 0 FROM made RETURNING id),
    words AS (INSERT INTO lessons (chapter_id, title, position, body) SELECT part.id, title, place, '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Read me"}]}]}' FROM part, (VALUES ('Areas', 0), ('Gaps', 1)) AS all_of (title, place) RETURNING id),
    own AS (INSERT INTO mentor_profiles (member_id, headline, bio, languages, time_zone, open_for_sessions, revision) SELECT id, 'Developer', 'Me', '{English}', 'Asia/Jakarta', true, 1 FROM author),
    hours AS (INSERT INTO mentor_availability (mentor_id, day_of_week, start_minute, end_minute) SELECT author.id, day, 1140, 1320 FROM author, generate_series(0, 6) AS day)
    SELECT author.id || ',' || made.id || ',' || (SELECT min(id) FROM words) FROM author, made`)
    .trim()
    .split(",") as [string, string, string];
  const path = `/courses/${course}-grid-basics/${lesson}-areas`;

  // A visitor sees it, also without the page's script. Its author doesn't.
  const plain = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  await plain.goto(path);
  await expect(book(plain, mentor)).toHaveAttribute("href", `/mentors/${id}?course=${course}&lesson=${lesson}`);
  await plain.context().close();
  await author.goto(path);
  await expect(author.getByRole("heading", { level: 1, name: "Areas" })).toBeVisible();
  await expect(book(author, mentor)).toHaveCount(0);

  const page = await (await browser.newContext()).newPage();
  for (const [mode, width] of [["light", 1280], ["dark", 1280], ["light", 320]] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(path);
    await showIn(page, mode);
    await expect(book(page, mentor)).toBeVisible();
    await isSound(page, errors);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await book(page, mentor).click();
  // Signing in leads back to here, and it still is about that lesson.
  const next = encodeURIComponent(`/mentors/${id}?course=${course}&lesson=${lesson}`);
  await expect(page.getByRole("link", { name: "Sign in to ask for a session" })).toHaveAttribute("href", `/sign-in?next=${next}`);
  await signInAsNew(page, student);
  await page.goto(`/mentors/${id}?course=${course}&lesson=${lesson}`);
  await expect(about(page)).toContainText("The lesson “Areas”");
  await isSound(page, errors);
  await page.getByRole("radiogroup", { name: /^\w+day, / }).getByRole("radio").first().click();
  await page.getByRole("textbox", { name: "What would you like to talk about?" }).fill("My areas overlap.");
  await send(page).click();
  await expect(page.getByRole("list", { name: `Your sessions with ${mentor}` }).getByRole("listitem")).toHaveCount(1);
  expect(run(`SELECT course_id || ',' || lesson_id FROM mentorship_bookings WHERE mentor_id = '${id}'`).trim()).toBe(`${course},${lesson}`);

  for (const [who, list] of [[page, "/my-sessions"], [author, "/my-mentorship"]] as const) {
    await who.goto(list);
    await expect(who.getByText("About the lesson")).toBeVisible();
    await expect(who.getByRole("link", { name: "Areas, in Grid <basics>" })).toHaveAttribute("href", path);
  }
  await isSound(author, errors);

  // A lesson that isn't theirs, or that isn't there, is no lesson to talk about.
  for (const query of [`course=${course}&lesson=999999`, `course=1&lesson=${lesson}`, "course=x&lesson=y"]) {
    await page.goto(`/mentors/${id}?${query}`);
    await expect(about(page)).toContainText("No");
  }
  // Closed, there is nothing to book.
  run(`UPDATE mentor_profiles SET open_for_sessions = false WHERE member_id = '${id}'`);
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1, name: "Areas" })).toBeVisible();
  await expect(book(page, mentor)).toHaveCount(0);
  await page.context().close();
});

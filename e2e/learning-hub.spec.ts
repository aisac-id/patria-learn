/** My learning as one page: what to go on with, the next sessions, what is saved, and what may fit. It makes up members, so it runs in a throwaway stack only. */
import { expect, test, type Page } from "@playwright/test";
import { courseId, inTestStack, isSound, lessonId, run, showIn, signInAsNew, watchErrors } from "./helpers";

// MAY_CHANGE is for another copy of the site that may be thrown away, with sample-data.sql in it.
test.skip(!inTestStack && !process.env.MAY_CHANGE, "signs people in and books sessions");
const errors = watchErrors();
const someone = () => `Hub ${Math.random().toString(36).slice(2, 8)}`;
const part = (page: Page, name: string) => page.locator("section").filter({ has: page.getByRole("heading", { level: 2, name, exact: true }) });
const parts = (page: Page) => page.getByRole("main").getByRole("heading", { level: 2 }).allTextContents();
/** The topic of each recommended course. */
const cards = (page: Page) => part(page, "Recommended for you").getByRole("article");

test("someone new is led to the catalog and the mentors, and sees what fits as soon as they pick topics", async ({ page }) => {
  await signInAsNew(page, someone());
  await page.goto("/my-learning");
  expect(await parts(page)).toEqual(["You have not saved a course yet", "Recommended for you"]);
  const start = part(page, "You have not saved a course yet");
  await expect(start.getByRole("link", { name: "Browse the catalog" })).toHaveAttribute("href", "/");
  await expect(start.getByRole("link", { name: "Find a mentor" })).toHaveAttribute("href", "/mentors?only=open");
  await expect(cards(page).filter({ hasText: /Beginner|Intermediate|Advanced/ })).toHaveCount(4);

  await part(page, "Recommended for you").getByRole("link", { name: "Pick my topics" }).click();
  await page.getByRole("checkbox", { name: "Design", exact: true }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  // By a link of the page, so nothing old may show either.
  await page.getByRole("navigation", { name: "Site" }).getByRole("link", { name: "My learning" }).click();
  await expect(page.getByText("From the topics you picked.")).toBeVisible();
  for (const card of await cards(page).allTextContents()) expect(card).toContain("Design");
  await expect(cards(page).filter({ hasText: "Rina" }).first()).toBeVisible();

  // What is saved needs no recommendation.
  const figma = cards(page).filter({ has: page.getByRole("link", { name: "Figma auto layout" }) });
  await figma.getByRole("link").first().click();
  await page.getByRole("button", { name: "Save course" }).click();
  await page.getByRole("link", { name: "See My learning" }).click();
  await expect(part(page, "Saved courses").getByRole("link", { name: "Figma auto layout" })).toBeVisible();
  await expect(figma).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("every part has its place, is there without scripts, and fits every width in light and dark", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const name = someone();
  await signInAsNew(page, name);
  const id = run(`SELECT id FROM members WHERE name = '${name}'`).trim();
  const called = `Reading plans ${name}`;
  // Months ahead, where no other test books Rina.
  const at = (days: number) => `date_trunc('hour', now()) + interval '${days} days'`;
  run(`
    INSERT INTO saved_courses (member_id, course_id) VALUES ('${id}', ${courseId("Figma auto layout")}), ('${id}', ${courseId("Responsive layouts with CSS Grid")});
    INSERT INTO finished_lessons (member_id, lesson_id) VALUES ('${id}', ${lessonId("Figma auto layout", "Turn it on")});
    INSERT INTO saved_mentors (member_id, mentor_id) SELECT '${id}', id FROM members WHERE name = 'Sekar' AND id LIKE 'sample-%';
    INSERT INTO mentorship_bookings (mentor_id, student_id, starts_at, ends_at, purpose, status, meeting_url) SELECT id, '${id}', ${at(320)}, ${at(320)} + interval '30 minutes', 'My grid of ${name}', 'confirmed', 'https://meet.example.org/one' FROM members WHERE name = 'Rina' AND id LIKE 'sample-%';
    INSERT INTO group_sessions (mentor_id, title, description, starts_at, ends_at, capacity, meeting_url) SELECT id, '${called}', 'Bring one.', ${at(310)}, ${at(310)} + interval '1 hour', 5, 'https://meet.example.org/many' FROM members WHERE name = 'Rina' AND id LIKE 'sample-%';
    INSERT INTO group_session_rsvps (session_id, member_id) SELECT id, '${id}' FROM group_sessions WHERE title = '${called}';`);
  try {
    await page.goto("/my-learning");
    expect(await parts(page)).toEqual(["Continue learning", "Upcoming sessions", "Saved courses", "Saved mentors", "Recommended for you"]);
    await expect(part(page, "Continue learning").getByRole("link", { name: "Go on with lesson 2" })).toBeVisible();
    const next = page.getByRole("list", { name: "Upcoming sessions" }).locator(":scope > li");
    await expect(next).toContainText([called, `My grid of ${name}`]);
    await expect(next.nth(0).getByRole("link", { name: /^Open the call/ })).toHaveAttribute("href", "https://meet.example.org/many");
    await expect(next.nth(1).getByRole("link", { name: /^Open the call/ })).toHaveAttribute("href", "https://meet.example.org/one");
    await expect(part(page, "Upcoming sessions").getByRole("link", { name: "All my sessions" })).toHaveAttribute("href", "/my-sessions");
    for (const mode of ["light", "dark"] as const) {
      await showIn(page, mode);
      for (const width of [320, 768, 1280, 2048]) {
        await page.setViewportSize({ width, height: 900 });
        await isSound(page, errors);
      }
    }
    // One answer of the server has it all.
    const plain = await browser.newContext({ javaScriptEnabled: false, storageState: await page.context().storageState() });
    const still = await plain.newPage();
    await still.goto("/my-learning");
    expect(await parts(still)).toEqual(await parts(page));
    await expect(still.getByRole("link", { name: called })).toBeVisible();
    await plain.close();
  } finally {
    run(`DELETE FROM mentorship_bookings WHERE student_id = '${id}'; DELETE FROM group_sessions WHERE title = '${called}'`);
  }
});

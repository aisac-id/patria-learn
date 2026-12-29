/** A student hands in work, its mentor says what to change, and the two of them can talk about it. It publishes a course, so it runs in a throwaway stack only. */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { giveRole, inTestStack, isSound, openAccountMenu, run, showIn, signInAsNew, watchErrors } from "./helpers";

// MAY_CHANGE is for another copy of the site that may be thrown away, with sample-data.sql in it.
test.skip(!inTestStack && !process.env.MAY_CHANGE, "signs people in and publishes a course");
const errors = watchErrors();
const rows = (page: Page, name: string) => page.getByRole("list", { name, exact: true }).locator(":scope > li");
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const said = (page: Page, text: string) => expect(page.getByRole("status").filter({ hasText: text })).toBeVisible();
const link = (page: Page) => page.getByRole("textbox", { name: "Link to your work" });

async function newcomer(browser: Browser, what: string) {
  const page = await (await browser.newContext()).newPage();
  const name = `${what} ${Math.random().toString(36).slice(2, 8)}`;
  await signInAsNew(page, name);
  return { page, name };
}
/** A mentor who is open, with a published course and one assignment in it. */
async function newAuthor(browser: Browser) {
  const author = await newcomer(browser, "Author");
  giveRole(author.name, "mentor");
  await author.page.reload();
  const first = (sql: string) => run(sql).trim().split("\n")[0]!;
  const id = first(`INSERT INTO mentor_profiles (member_id, headline, bio, time_zone, meeting_url, open_for_sessions) SELECT id, 'Layouts', 'Me', 'Asia/Jakarta', 'https://meet.example.org/room', true FROM members WHERE name = '${author.name}' RETURNING member_id`);
  run(`INSERT INTO mentor_availability (mentor_id, day_of_week, start_minute, end_minute) SELECT '${id}', day, 540, 1020 FROM generate_series(0, 6) AS day`);
  const course = first(`INSERT INTO courses (title, description, level, topic_id, author_id, author_name, status, published_at) VALUES ('Course of ${author.name}', 'x', 'Beginner', (SELECT min(id) FROM topics), '${id}', '${author.name}', 'published', now()) RETURNING id`);
  const assignment = first(`INSERT INTO course_assignments (course_id, title, instructions, position) VALUES (${course}, 'A card', 'Build a card.', 0) RETURNING id`);
  return { ...author, id, course, assignment, path: `/courses/${course}/assignments/${assignment}` };
}

test("a student hands in, the mentor asks for a change, and the student hands in again and asks for a session", async ({ browser }) => {
  test.setTimeout(150_000);
  const [author, student, stranger] = [await newAuthor(browser), await newcomer(browser, "Student"), await newcomer(browser, "Stranger")];
  const visitor = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  await visitor.goto(author.path);
  const path = new URL(visitor.url()).pathname;
  await expect(visitor.getByRole("link", { name: "Sign in to hand in your work" })).toHaveAttribute("href", `/sign-in?next=${encodeURIComponent(path)}`);

  await student.page.goto(path);
  await press(student.page, "Hand in");
  await expect(student.page.getByText("Paste a link to your work.")).toBeVisible();
  await expect(link(student.page)).toBeFocused();
  await isSound(student.page, errors);
  await link(student.page).fill("example.org/card");
  await student.page.getByRole("textbox", { name: "What do you want to say about it?" }).fill("The <b>border</b> was hard.");
  // What is typed is still there after a look at another page.
  await student.page.reload();
  await expect(link(student.page)).toHaveValue("example.org/card");
  await press(student.page, "Hand in");
  await said(student.page, `Handed in. Only you and ${author.name} see it.`);
  await expect(rows(student.page, "Your work")).toContainText(["Waiting for feedback"]);
  const work = student.page.getByRole("link", { name: "example.org/card (opens in a new tab)" });
  await expect(work).toHaveAttribute("href", "https://example.org/card");
  await expect(work).toHaveAttribute("rel", "noopener noreferrer nofollow ugc");
  await isSound(student.page, errors);

  // Nobody else sees it: not on the page of the assignment, nor by sending an answer.
  await stranger.page.goto(path);
  await expect(link(stranger.page)).toHaveValue("");
  expect(await stranger.page.content()).not.toContain("example.org/card");
  const id = run(`SELECT id FROM assignment_submissions WHERE assignment_id = ${author.assignment}`).trim();
  const answer = (page: Page) => page.evaluate(async (id) => (await fetch(`/api/work/${id}`, { method: "PUT", body: JSON.stringify({ state: "reviewed", feedback: "x", revision: 1, save: "12345678", by: "hand" }) })).status, id);
  expect(await answer(stranger.page)).toBe(403);
  giveRole(stranger.name, "mentor");
  expect(await answer(stranger.page)).toBe(404);

  await author.page.goto("/");
  await openAccountMenu(author.page);
  await author.page.getByRole("menuitem", { name: "My mentorship, 1 waiting" }).click();
  await author.page.getByRole("navigation", { name: "Mentor pages" }).getByRole("link", { name: "Work, 1 waiting" }).click();
  await expect(rows(author.page, "Work of students")).toContainText([student.name]);
  await expect(author.page.getByText("The <b>border</b> was hard.")).toBeVisible();
  await press(author.page, "Give feedback");
  await press(author.page, "Send");
  await expect(author.page.getByText("Say which of the two it is.")).toBeVisible();
  await expect(author.page.getByText("Write what is good, and what to do next.")).toBeVisible();
  await isSound(author.page, errors);
  await author.page.getByRole("radio", { name: "Not yet" }).click();
  await author.page.getByRole("textbox", { name: "Your feedback" }).fill("Good colors.\nMake the border thinner.");
  await press(author.page, "Send");
  await said(author.page, `${student.name} sees your feedback now.`);
  await expect(author.page.getByRole("navigation", { name: "Mentor pages" }).getByRole("link", { name: "Work", exact: true })).toBeVisible();
  await isSound(author.page, errors);

  // The student's page is older than the answer, so it can't write over it unseen.
  await press(student.page, "Hand in again");
  await press(student.page, "Hand in");
  await expect(student.page.getByRole("alert").filter({ hasText: "answered meanwhile" })).toBeVisible();
  await student.page.keyboard.press("Escape");
  await student.page.goto("/my-learning");
  await student.page.getByRole("navigation", { name: "My learning pages" }).getByRole("link", { name: "Work" }).click();
  await expect(rows(student.page, "My work")).toContainText(["Not done yet"]);
  await expect(rows(student.page, "My work")).toContainText(["Make the border thinner."]);
  await isSound(student.page, errors);
  await press(student.page, "Hand in again");
  await expect(link(student.page)).toHaveValue(/example\.org\/card/);
  await isSound(student.page, errors);
  await press(student.page, "Hand in");
  await said(student.page, "Handed in.");
  await expect(rows(student.page, "My work")).toContainText([`${author.name}, about what was there before`]);

  // A session about it starts with a link to the work, about the right course.
  await student.page.getByRole("link", { name: "Book a session about it" }).click();
  await expect(student.page.getByRole("textbox", { name: "What would you like to talk about?" })).toHaveValue("Look at my work for “A card”: https://example.org/card");
  await expect(student.page.getByRole("combobox", { name: "Is it about a course?" })).toContainText(`Course of ${author.name}`);

  await student.page.goto(path);
  await press(student.page, "Take back");
  await expect(student.page.getByRole("alertdialog")).toContainText("the feedback on it is deleted too");
  await student.page.getByRole("alertdialog").getByRole("button", { name: "Take back" }).click();
  await said(student.page, "Your work is gone from here.");
  await expect(link(student.page)).toHaveValue("");
  await author.page.reload();
  await expect(author.page.getByText("Nobody has handed in anything yet")).toBeVisible();
  expect(errors).toEqual([]);
});

test("a mentor who deletes an assignment is told what goes with it, and a suspended one gets no work", async ({ browser }) => {
  const [author, student] = [await newAuthor(browser), await newcomer(browser, "Student")];
  run(`INSERT INTO assignment_submissions (assignment_id, student_id, submission_url) SELECT ${author.assignment}, id, 'https://example.org/one' FROM members WHERE name = '${student.name}'`);
  run(`UPDATE mentor_profiles SET suspended_at = now() WHERE member_id = '${author.id}'`);
  await student.page.goto(author.path);
  await expect(rows(student.page, "Your work")).toHaveCount(1);
  await expect(student.page.getByRole("button", { name: "Hand in again" })).toHaveCount(0);
  await expect(student.page.getByRole("link", { name: "Book a session about it" })).toHaveCount(0);
  await author.page.goto("/my-mentorship/work");
  await expect(author.page.getByText("An admin suspended your page")).toBeVisible();
  await expect(author.page.getByRole("button", { name: "Give feedback" })).toHaveCount(0);

  await author.page.goto(`/my-courses/${author.course}`);
  const listed = rows(author.page, "Practice");
  await expect(listed).toContainText(["1 handed in"]);
  await listed.getByRole("button", { name: "Delete" }).click();
  await expect(author.page.getByRole("alertdialog")).toContainText("what a student handed in for it is deleted too");
  await author.page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await said(author.page, "“A card” is deleted.");
  await student.page.goto("/my-learning/work");
  await expect(student.page.getByText("You have not handed in anything yet")).toBeVisible();
  await isSound(student.page, errors);
});

test("the lists of both, and the page of an assignment, fit every width in light and dark", async ({ browser }) => {
  test.setTimeout(150_000);
  const [author, student] = [await newAuthor(browser), await newcomer(browser, "Student")];
  const long = "Averylongwordthatneverends".repeat(6);
  run(`INSERT INTO assignment_submissions (assignment_id, student_id, submission_url, notes, status, mentor_feedback, reviewed_at) SELECT ${author.assignment}, id, 'https://example.org/${long}', '${long}', 'needs_revision', '${long}', now() FROM members WHERE name = '${student.name}'`);
  for (const [page, path] of [[student.page, author.path], [student.page, "/my-learning/work"], [author.page, "/my-mentorship/work"]] as const) {
    await page.goto(path);
    for (const mode of ["light", "dark"] as const) {
      await showIn(page, mode);
      for (const width of [320, 768, 1280, 2048]) {
        await page.setViewportSize({ width, height: 900 });
        await isSound(page, errors);
      }
    }
  }
});

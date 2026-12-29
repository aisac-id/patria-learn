/** A session from a mentor's first page to its end, for both of its people. It signs people in, so it runs in a throwaway stack only. */
import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { giveRole, inTestStack, isSound, openAccountMenu, run, showIn, signIn, signInAsNew, watchErrors } from "./helpers";

// MAY_CHANGE is for another copy of the site that may be thrown away, with sample-data.sql in it.
test.skip(!inTestStack && !process.env.MAY_CHANGE, "signs people in");
const errors = watchErrors();
/** Everyone in here is new, so no other test looks at them. */
const someone = (what: string) => `${what} ${Math.random().toString(36).slice(2, 8)}`;
const idOf = (name: string) => run(`SELECT id FROM members WHERE name = '${name}'`).trim();
const title = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const list = (page: Page, name: string) => page.getByRole("list", { name, exact: true }).getByRole("listitem");
const past = "Sessions that are past or called off";
const dialog = (page: Page) => page.locator("[role=dialog], [role=alertdialog]");
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const said = (page: Page, text: string) => expect(page.getByRole("status").filter({ hasText: text })).toBeVisible();
const freeTimes = async (page: Page, id: string) => ((await (await page.request.get(`/api/mentors/${id}/slots`)).json()) as { slots: { startsAt: string }[] }).slots.map(({ startsAt }) => startsAt);

/** Someone new in a browser of their own. */
async function newcomer(browser: Browser, what: string) {
  const page = await (await browser.newContext()).newPage();
  const name = someone(what);
  await signInAsNew(page, name);
  return { page, name, id: idOf(name) };
}
async function newMentor(browser: Browser) {
  const mentor = await newcomer(browser, "Mentor");
  giveRole(mentor.name, "mentor");
  run(`INSERT INTO mentor_profiles (member_id, headline, bio, languages, time_zone, meeting_url, open_for_sessions, revision) VALUES ('${mentor.id}', 'Developer', 'Me', '{English}', 'Asia/Jakarta', 'https://meet.example.org/usual', true, 1);
    INSERT INTO mentor_topics (mentor_id, topic_id) SELECT '${mentor.id}', min(id) FROM topics;
    INSERT INTO mentor_availability (mentor_id, day_of_week, start_minute, end_minute) VALUES ('${mentor.id}', 1, 600, 660)`);
  return mentor;
}
/** A session as it is stored: `starts` as Postgres adds it to now. */
const put = (mentor: string, student: string, starts: string, status = "pending") =>
  run(`INSERT INTO mentorship_bookings (mentor_id, student_id, starts_at, ends_at, purpose, status) VALUES ('${mentor}', '${student}', now() + interval '${starts}', now() + interval '${starts}' + interval '30 minutes', 'My grid', '${status}') RETURNING id`).trim().split("\n")[0]!;

for (const [look, mode, width] of [["in light", "light", 1280], ["in dark", "dark", 1280], ["on a phone", "light", 390]] as const)
  test(`from a mentor's first page to a session that is called off, ${look}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const [mentor, student] = [await newcomer(browser, "Mentor"), await newcomer(browser, "Student")];
    for (const { page } of [mentor, student]) {
      await showIn(page, mode);
      await page.setViewportSize({ width, height: 844 });
    }
    // The mentor says who they are, and when they have time.
    giveRole(mentor.name, "mentor");
    await mentor.page.goto("/my-mentorship");
    await mentor.page.getByRole("link", { name: "Make my mentor page" }).click();
    await mentor.page.getByRole("textbox", { name: "Who you are, in one line" }).fill("Backend developer");
    await mentor.page.getByRole("textbox", { name: "More about you" }).fill("Bring your query.");
    await mentor.page.getByRole("textbox", { name: "Languages you speak in a session" }).fill("English");
    await mentor.page.getByRole("radio", { name: /^Open/ }).check();
    await press(mentor.page, "Save");
    await expect(mentor.page.getByText("Saved. Everyone can read it now.")).toBeVisible();
    await mentor.page.getByRole("navigation", { name: "Mentor pages" }).getByRole("link", { name: "My hours" }).click();
    for (const day of ["Monday", "Thursday"]) await press(mentor.page, `Add hours on ${day}`);
    await press(mentor.page, "Save");
    await expect(mentor.page.getByText("Saved.", { exact: true })).toBeVisible();
    const before = await freeTimes(mentor.page, mentor.id);
    expect(before.length).toBeGreaterThan(5);

    // The student asks for the first time.
    await student.page.goto(`/mentors/${mentor.id}`);
    await student.page.getByRole("radiogroup", { name: /^\w+day, / }).getByRole("radio").first().click();
    await student.page.getByRole("textbox", { name: "What would you like to talk about?" }).fill("My query is slow.");
    await press(student.page, "Ask for this time");
    await student.page.getByRole("link", { name: "All my sessions" }).click();
    await expect(list(student.page, "Sessions ahead")).toContainText("Pending");
    expect(await freeTimes(student.page, mentor.id)).toEqual(before.slice(1));

    // The mentor confirms, with the link that has to be there.
    await mentor.page.goto("/");
    await openAccountMenu(mentor.page);
    await mentor.page.getByRole("menuitem", { name: "My mentorship, 1 waiting" }).click();
    await expect(list(mentor.page, "Requests")).toContainText("My query is slow.");
    await press(mentor.page, "Confirm");
    await dialog(mentor.page).getByRole("button", { name: "Confirm" }).click();
    await expect(dialog(mentor.page).getByText("This isn't a link.")).toBeVisible();
    await dialog(mentor.page).getByRole("textbox", { name: "Link to the call" }).fill("meet.example.org/room");
    await dialog(mentor.page).getByRole("textbox", { name: "A note, if you like" }).fill("Bring the plan of your query.");
    await isSound(mentor.page, errors);
    await dialog(mentor.page).getByRole("button", { name: "Confirm" }).click();
    await said(mentor.page, `You confirmed the session with ${student.name}.`);
    await expect(list(mentor.page, "Confirmed sessions")).toHaveCount(1);
    await expect(mentor.page.getByText("Nobody is waiting.")).toBeVisible();
    await isSound(mentor.page, errors);

    // The student sees it, and takes it to their calendar.
    await student.page.reload();
    const row = list(student.page, "Sessions ahead");
    for (const text of ["Confirmed", "Bring the plan of your query."]) await expect(row).toContainText(text);
    await expect(row.getByRole("link", { name: /^Open the call/ })).toHaveAttribute("href", "https://meet.example.org/room");
    const [download] = await Promise.all([student.page.waitForEvent("download"), row.getByRole("link", { name: /^Add to calendar/ }).click()]);
    expect(await readFile(await download.path(), "utf8")).toContain("LOCATION:https://meet.example.org/room\r\n");
    await isSound(student.page, errors);

    // They cancel, say why, and the time is free again.
    await press(student.page, "Cancel session");
    await dialog(student.page).getByRole("button", { name: "Cancel session" }).click();
    await expect(dialog(student.page).getByText("Say why, so the other person knows.")).toBeVisible();
    await dialog(student.page).getByRole("textbox", { name: "Why?" }).fill("I'm ill.");
    await dialog(student.page).getByRole("button", { name: "Cancel session" }).click();
    await said(student.page, `You cancelled the session with ${mentor.name}.`);
    await expect(student.page.getByText("You have no session ahead.")).toBeVisible();
    await expect(list(student.page, past)).toContainText("Why you cancelled");
    expect(await freeTimes(student.page, mentor.id)).toEqual(before);
    await mentor.page.reload();
    await expect(list(mentor.page, past)).toContainText(`Why ${student.name} cancelled`);
    await expect(list(mentor.page, past)).toContainText("I'm ill.");
    for (const { page } of [mentor, student]) await page.context().close();
  });

test("a mentor declines one request, and marks a session that took place as completed", async ({ browser }) => {
  test.setTimeout(60_000);
  const [mentor, student] = [await newMentor(browser), await newcomer(browser, "Student")];
  put(mentor.id, student.id, "2 days");
  put(mentor.id, student.id, "-2 days", "confirmed");
  put(mentor.id, student.id, "-3 days");
  await mentor.page.goto("/my-mentorship");
  await press(mentor.page, "Decline");
  await dialog(mentor.page).getByRole("textbox", { name: "A note, if you like" }).fill("Ask me again next week.");
  await dialog(mentor.page).getByRole("button", { name: "Decline" }).click();
  await said(mentor.page, `You declined the session with ${student.name}.`);
  await press(mentor.page, "Mark as completed");
  await dialog(mentor.page).getByRole("button", { name: "Yes, it did" }).click();
  await said(mentor.page, `The session with ${student.name} is completed.`);
  await expect(list(mentor.page, past)).toContainText(["Declined", "Completed", "Not answered"]);
  // All that is left to do is to write down what they talked about.
  await expect(list(mentor.page, past).getByRole("button")).toHaveText(["Write notes"]);

  await student.page.goto("/my-sessions");
  await expect(list(student.page, past)).toContainText([`Note from ${mentor.name}`, "Completed", "Not answered"]);
  for (const { page } of [mentor, student]) await page.context().close();
});

test("a page that shows an old state changes nothing, and then shows the new one", async ({ browser }) => {
  const [mentor, student] = [await newMentor(browser), await newcomer(browser, "Student")];
  const id = put(mentor.id, student.id, "2 days");
  await mentor.page.goto("/my-mentorship");
  await press(mentor.page, "Confirm");
  // The usual link of the mentor is filled in.
  await expect(dialog(mentor.page).getByRole("textbox", { name: "Link to the call" })).toHaveValue("https://meet.example.org/usual");
  run(`UPDATE mentorship_bookings SET status = 'cancelled', cancel_reason = 'I am ill', cancelled_by = student_id, revision = 1 WHERE id = ${id}`);
  await dialog(mentor.page).getByRole("button", { name: "Confirm" }).click();
  await said(mentor.page, "This session changed meanwhile. The list shows how it is now.");
  await expect(list(mentor.page, past)).toContainText("Cancelled");
  for (const { page } of [mentor, student]) await page.context().close();
});

test("a suspended mentor and one without the role can't confirm, and still decline", async ({ browser }) => {
  test.setTimeout(60_000);
  const [mentor, student] = [await newMentor(browser), await newcomer(browser, "Student")];
  put(mentor.id, student.id, "2 days");
  put(mentor.id, student.id, "3 days");
  run(`UPDATE mentor_profiles SET suspended_at = now() WHERE member_id = '${mentor.id}'`);
  await mentor.page.goto("/my-mentorship");
  await expect(mentor.page.getByText("An admin suspended your page, so you can't confirm sessions.")).toBeVisible();
  await expect(mentor.page.getByRole("button", { name: "Confirm", exact: true })).toHaveCount(0);
  await expect(mentor.page.getByRole("button", { name: "Decline", exact: true })).toHaveCount(2);
  await student.page.goto("/my-sessions");
  await expect(list(student.page, "Sessions ahead").first()).toContainText(`${mentor.name} can't confirm sessions now.`);
  await expect(student.page.getByRole("main")).not.toContainText("suspended");

  giveRole(mentor.name, "student");
  await mentor.page.reload();
  await expect(mentor.page.getByText("You aren't a mentor any more, so you can't confirm sessions.")).toBeVisible();
  await mentor.page.getByRole("button", { name: "Decline", exact: true }).first().click();
  await dialog(mentor.page).getByRole("button", { name: "Decline" }).click();
  await said(mentor.page, `You declined the session with ${student.name}.`);
  await openAccountMenu(mentor.page);
  await expect(mentor.page.getByRole("menuitem", { name: "My mentorship, 1 waiting" })).toBeVisible();
  for (const { page } of [mentor, student]) await page.context().close();
});

test("each page is for whom it is, and says what to do when it is empty", async ({ page, browser }) => {
  for (const path of ["/my-sessions", "/my-mentorship"]) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/sign-in\\?next=${encodeURIComponent(path)}$`));
  }
  const student = await newcomer(browser, "Student");
  await openAccountMenu(student.page);
  await expect(student.page.getByRole("menuitem", { name: /^My mentorship/ })).toHaveCount(0);
  await student.page.getByRole("menuitem", { name: "My sessions" }).click();
  await expect(student.page.getByRole("heading", { name: "You have not asked for a session yet" })).toBeVisible();
  await student.page.getByRole("link", { name: "Find a mentor" }).click();
  await expect(title(student.page, "Mentors")).toBeVisible();
  expect((await student.page.goto("/my-mentorship"))?.status()).toBe(403);
  const mentor = await newMentor(browser);
  await mentor.page.goto("/my-mentorship");
  await expect(mentor.page.getByRole("heading", { name: "Nobody has asked for a session yet" })).toBeVisible();
  await isSound(mentor.page, errors);
  for (const each of [mentor, student]) await each.page.context().close();
});

test("both pages are sound in light, in dark and on a phone", async ({ page }) => {
  test.slow();
  for (const [name, path, heading] of [["Rina", "/my-mentorship", "My mentorship"], ["Wulan", "/my-sessions", "My sessions"]] as const) {
    await signIn(page, name, path);
    await expect(title(page, heading)).toBeVisible();
    await expect(list(page, past).first()).toBeVisible();
    for (const [mode, width] of [["light", 1280], ["dark", 1280], ["light", 390], ["dark", 320]] as const) {
      await showIn(page, mode);
      await page.setViewportSize({ width, height: 844 });
      await isSound(page, errors);
    }
    await page.context().clearCookies();
  }
});

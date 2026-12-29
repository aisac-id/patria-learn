/** Moving a session to another time, by its student and by its mentor. It signs people in, so it runs in a throwaway stack only. */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { giveRole, inTestStack, isSound, openAccountMenu, run, showIn, signInAsNew, watchErrors } from "./helpers";

// MAY_CHANGE is for another copy of the site that may be thrown away, with sample-data.sql in it.
test.skip(!inTestStack && !process.env.MAY_CHANGE, "signs people in");
const errors = watchErrors();
/** Everyone in here is new, so no other test looks at them. */
const someone = (what: string) => `${what} ${Math.random().toString(36).slice(2, 8)}`;
const list = (page: Page, name: string) => page.getByRole("list", { name, exact: true }).getByRole("listitem");
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const times = (page: Page) => page.getByRole("radiogroup", { name: /^\w+day, / }).getByRole("radio");
const dialog = (page: Page) => page.locator("[role=dialog], [role=alertdialog]");

async function newcomer(browser: Browser, what: string) {
  const page = await (await browser.newContext()).newPage();
  const name = someone(what);
  await signInAsNew(page, name);
  return { page, name, id: run(`SELECT id FROM members WHERE name = '${name}'`).trim() };
}
/** A mentor with an hour every day, a student, and a confirmed session on the first day that has room. */
async function pair(browser: Browser, status = "confirmed") {
  const [mentor, student] = [await newcomer(browser, "Mentor"), await newcomer(browser, "Student")];
  giveRole(mentor.name, "mentor");
  run(`INSERT INTO mentor_profiles (member_id, headline, bio, languages, time_zone, meeting_url, open_for_sessions, revision) VALUES ('${mentor.id}', 'Developer', 'Me', '{English}', 'UTC', 'https://meet.example.org/usual', true, 1);
    INSERT INTO mentor_availability (mentor_id, day_of_week, start_minute, end_minute) SELECT '${mentor.id}', day, 600, 720 FROM generate_series(0, 6) AS day`);
  const id = run(`INSERT INTO mentorship_bookings (mentor_id, student_id, starts_at, ends_at, purpose, status, meeting_url) VALUES ('${mentor.id}', '${student.id}', date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' + interval '3 days 10 hours', date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' + interval '3 days 10 hours 30 minutes', 'My grid breaks', '${status}', 'https://meet.example.org/first') RETURNING id`).trim().split("\n")[0]!;
  return { mentor, student, id };
}

for (const [look, mode, width] of [["in light", "light", 1280], ["in dark", "dark", 1280], ["on a phone", "light", 390]] as const)
  test(`a student moves a session, and their mentor confirms the new time, ${look}`, async ({ browser }) => {
    test.setTimeout(90_000);
    const { mentor, student, id } = await pair(browser);
    for (const { page } of [mentor, student]) {
      await showIn(page, mode);
      await page.setViewportSize({ width, height: 844 });
    }
    await student.page.goto("/my-sessions");
    await list(student.page, "Sessions ahead").getByRole("link", { name: "Move" }).click();
    await expect(student.page.getByRole("heading", { level: 1, name: `Move the session with ${mentor.name}` })).toBeVisible();
    await expect(student.page.getByRole("textbox")).toHaveCount(0);
    await press(student.page, "Move it to this time");
    await expect(student.page.getByText("Pick a time first.")).toBeVisible();
    const time = (await times(student.page).first().textContent())!;
    await times(student.page).first().click();
    await isSound(student.page, errors);
    await press(student.page, "Move it to this time");
    await expect(student.page).toHaveURL(/\/my-sessions$/);
    const row = list(student.page, "Sessions ahead");
    for (const text of ["Pending", "You moved it", "It was on", "My grid breaks", `${time} to`]) await expect(row).toContainText(text);
    await expect(row.getByRole("link", { name: /^(Open the call|Add to calendar)/ })).toHaveCount(0);
    await isSound(student.page, errors);

    await mentor.page.goto("/my-mentorship");
    await expect(list(mentor.page, "Requests")).toContainText(`${student.name} moved it`);
    await press(mentor.page, "Confirm");
    await dialog(mentor.page).getByRole("button", { name: "Confirm" }).click();
    await expect(list(mentor.page, "Confirmed sessions")).toHaveCount(1);
    await isSound(mentor.page, errors);
    await student.page.reload();
    await expect(row).toContainText("Confirmed");
    expect((await student.page.request.get(`/api/mentorship/bookings/${id}/calendar.ics`)).status()).toBe(200);
    for (const { page } of [mentor, student]) await page.context().close();
  });

test("a mentor moves a request, and the student says yes to it", async ({ browser }) => {
  test.setTimeout(60_000);
  const { mentor, student } = await pair(browser, "pending");
  await mentor.page.goto("/my-mentorship");
  await list(mentor.page, "Requests").getByRole("link", { name: "Move" }).click();
  await times(mentor.page).last().click();
  const link = mentor.page.getByRole("textbox", { name: "Link to the call" });
  await expect(link).toHaveValue("https://meet.example.org/first");
  await link.fill("nothing");
  await press(mentor.page, "Move it to this time");
  await expect(mentor.page.getByText("This isn't a link.")).toBeVisible();
  await expect(link).toBeFocused();
  await isSound(mentor.page, errors);
  await link.fill("meet.example.org/new");
  await press(mentor.page, "Move it to this time");
  await expect(mentor.page).toHaveURL(/\/my-mentorship$/);
  const moved = list(mentor.page, "Sessions you moved");
  await expect(moved).toContainText("You moved it");
  await expect(moved.getByRole("button")).toHaveText(["Cancel session"]);
  await expect(mentor.page.getByText("Nobody is waiting.")).toBeVisible();

  await student.page.goto(`/mentors/${mentor.id}`);
  await expect(student.page.getByText(`${mentor.name} moved a session.`)).toBeVisible();
  await openAccountMenu(student.page);
  await student.page.getByRole("menuitem", { name: "My sessions, 1 waiting" }).click();
  const row = list(student.page, "Sessions ahead");
  await expect(row).toContainText("Say whether the new time suits you.");
  await isSound(student.page, errors);
  await press(student.page, "Say yes");
  await dialog(student.page).getByRole("button", { name: "Yes, it does" }).click();
  await expect(student.page.getByRole("status").filter({ hasText: `The session with ${mentor.name} is confirmed.` })).toBeVisible();
  await expect(row.getByRole("link", { name: /^Open the call/ })).toHaveAttribute("href", "https://meet.example.org/new");
  for (const { page } of [mentor, student]) await page.context().close();
});

test("a time that someone else took meanwhile isn't given twice, and the page then shows what is left", async ({ browser }) => {
  test.setTimeout(60_000);
  const { mentor, student, id } = await pair(browser);
  await student.page.goto(`/move-session/${id}`);
  await times(student.page).first().click();
  const picked = student.page.getByRole("radiogroup", { name: /^\w+day, / }).getByRole("radio", { checked: true });
  const start = Number(await picked.evaluate((radio) => (radio.parentElement!.querySelector("input[type=radio]") as HTMLInputElement | null)?.value ?? (radio as HTMLInputElement).value));
  const before = await times(student.page).count();
  const other = await newcomer(browser, "Other");
  run(`INSERT INTO mentorship_bookings (mentor_id, student_id, starts_at, ends_at, purpose) VALUES ('${mentor.id}', '${other.id}', to_timestamp(${start / 1000}), to_timestamp(${start / 1000}) + interval '30 minutes', 'Faster')`);
  await press(student.page, "Move it to this time");
  await expect(student.page.getByText("Not moved. That time isn't free any more. Pick another one.")).toBeVisible();
  await expect(times(student.page)).toHaveCount(before - 1);
  await expect(picked).toHaveCount(0);

  // For everyone else it isn't there, and after three times it stays where it is.
  expect((await other.page.goto(`/move-session/${id}`))!.status()).toBe(404);
  run(`UPDATE mentorship_bookings SET moves = 3 WHERE id = ${id}`);
  await student.page.reload();
  await expect(student.page.getByText("It was moved 3 times already.")).toBeVisible();
  await isSound(student.page, errors);
  await student.page.getByRole("main").getByRole("link", { name: "My sessions" }).last().click();
  await expect(list(student.page, "Sessions ahead").getByRole("link", { name: "Move" })).toHaveCount(0);
  for (const { page } of [mentor, student, other]) await page.context().close();
});

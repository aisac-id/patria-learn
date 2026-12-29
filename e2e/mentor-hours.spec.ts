/** A mentor says when they have time, and the free times come out of it. It signs people in, so it runs in a throwaway stack only. */
import { expect, test, type Page } from "@playwright/test";
import { giveRole, inTestStack, isSound, run, showIn, signIn, signInAsNew, watchErrors } from "./helpers";

// MAY_CHANGE is for another copy of the site that may be thrown away, with sample-data.sql in it.
test.skip(!inTestStack && !process.env.MAY_CHANGE, "signs people in");
const errors = watchErrors();
/** Everyone in here is new, so no other test looks at them. */
const someone = () => `Hours ${Math.random().toString(36).slice(2, 8)}`;
const title = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const save = (page: Page) => page.getByRole("button", { name: "Save", exact: true });
const saved = (page: Page) => page.getByText("Saved.", { exact: true });
const idOf = (name: string) => run(`SELECT id FROM members WHERE name = '${name}'`).trim();
const address = "/my-mentorship/availability";
/** A new mentor with a page, in Jakarta, on the page for their hours. */
async function newMentor(page: Page, open = true) {
  const name = someone();
  await signInAsNew(page, name);
  giveRole(name, "mentor");
  run(`INSERT INTO mentor_profiles (member_id, headline, bio, languages, time_zone, open_for_sessions, revision) VALUES ('${idOf(name)}', 'Developer', 'Me', '{English}', 'Asia/Jakarta', ${open}, 1)`);
  await page.goto(address);
  await expect(title(page, "My hours")).toBeVisible();
  return idOf(name);
}
const add = (page: Page, day: string) => page.getByRole("button", { name: `Add hours on ${day}`, exact: true }).click();
const hours = (page: Page, day: string) => page.getByRole("group", { name: new RegExp(`^${day}, \\d\\d:`) });
async function pick(page: Page, name: string, option: string) {
  await page.getByRole("combobox", { name, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
  // The next list can have the same words in it.
  await expect(page.getByRole("listbox")).toHaveCount(0);
}
/** The free times as the clocks in Jakarta show them, such as "Mon 19:00". */
async function free(page: Page, id: string) {
  const response = await page.request.get(`/api/mentors/${id}/slots`);
  const { slots } = (await response.json()) as { slots?: { startsAt: string }[] };
  const said = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", weekday: "short", hour: "2-digit", minute: "2-digit" });
  return { status: response.status(), slots: slots?.map(({ startsAt }) => said.format(new Date(startsAt)).replace(",", "")) };
}

test("only a mentor has hours, and only once they have a page", async ({ page }) => {
  await page.goto(address);
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fmy-mentorship%2Favailability$/);
  const name = someone();
  await signInAsNew(page, name);
  expect((await page.goto(address))?.status()).toBe(403);
  giveRole(name, "mentor");
  expect((await page.goto(address))?.status()).toBe(200);
  await expect(title(page, "First make your mentor page")).toBeVisible();
  await page.getByRole("link", { name: "Make my mentor page" }).click();
  await expect(title(page, "My mentor page")).toBeVisible();
  await page.getByRole("navigation", { name: "Mentor pages" }).getByRole("link", { name: "My hours" }).click();
  await expect(title(page, "First make your mentor page")).toBeVisible();
});

test("the hours of a week become free times, and a day off takes them away", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const id = await newMentor(page);
  const visitor = await (await browser.newContext()).newPage();
  expect(await free(visitor, id)).toEqual({ status: 200, slots: [] });

  await add(page, "Monday");
  await expect(hours(page, "Monday")).toHaveAccessibleName("Monday, 19:00 to 21:00");
  await add(page, "Wednesday");
  await pick(page, "Shortest notice", "1 hour");
  await pick(page, "How far ahead", "2 weeks");
  // Nobody can ask for it before it is saved.
  expect((await free(visitor, id)).slots).toEqual([]);
  await save(page).click();
  await expect(saved(page)).toBeVisible();
  const { slots } = await free(visitor, id);
  expect([...new Set(slots)].sort()).toEqual(["Mon 19:00", "Mon 19:45", "Mon 20:30", "Wed 19:00", "Wed 19:45", "Wed 20:30"]);

  // A longer session, without a pause.
  await pick(page, "Length of a session", "60 minutes");
  await pick(page, "Pause between two sessions", "No pause");
  await save(page).click();
  await expect.poll(async () => [...new Set((await free(visitor, id)).slots)].sort()).toEqual(["Mon 19:00", "Mon 20:00", "Wed 19:00", "Wed 20:00"]);

  // A day off on the next Wednesday that is more than two days away: the other one stays.
  const day = new Date(Date.now() + 3 * 86_400_000);
  while (day.getUTCDay() !== 3) day.setUTCDate(day.getUTCDate() + 1);
  await page.getByLabel("A day that differs").fill(day.toISOString().slice(0, 10));
  await page.getByRole("button", { name: "Add day" }).click();
  const before = (await free(visitor, id)).slots!.filter((slot) => slot.startsWith("Wed")).length;
  await save(page).click();
  await expect.poll(async () => (await free(visitor, id)).slots!.filter((slot) => slot.startsWith("Wed")).length).toBe(before - 2);

  // It is all there again.
  await page.reload();
  await expect(hours(page, "Wednesday").first()).toHaveAccessibleName("Wednesday, 19:00 to 21:00");
  await expect(page.getByRole("combobox", { name: "Length of a session" })).toContainText("60 minutes");
  await expect(page.getByRole("combobox", { name: "Pause between two sessions" })).toContainText("No pause");
  await expect(page.getByRole("heading", { name: /^Wednesday, \d/ })).toBeVisible();

  // Suspended or without the role, nobody finds the mentor. Closed, there is nothing to ask for.
  run(`UPDATE mentor_profiles SET suspended_at = now() WHERE member_id = '${id}'`);
  expect((await free(visitor, id)).status).toBe(404);
  await page.reload();
  await expect(page.getByText("An admin suspended your page, so nobody can see your free times now.")).toBeVisible();
  run(`UPDATE mentor_profiles SET suspended_at = null, open_for_sessions = false WHERE member_id = '${id}'`);
  expect(await free(visitor, id)).toEqual({ status: 200, slots: [] });
  await page.reload();
  await expect(page.getByText("You're closed for new sessions")).toBeVisible();
  await visitor.context().close();
});

test("hours that can't be are said where they are, and aren't saved", async ({ page }) => {
  const id = await newMentor(page);
  await add(page, "Friday");
  await add(page, "Friday");
  await hours(page, "Friday").last().getByRole("combobox", { name: "From" }).click();
  await page.getByRole("option", { name: "20:00" }).click();
  await expect(page.getByText("This overlaps 19:00 to 21:00.")).toBeVisible();
  await save(page).click();
  await expect(hours(page, "Friday").last().getByRole("combobox", { name: "From" })).toBeFocused();
  await hours(page, "Friday").last().getByRole("button", { name: /^Delete/ }).click();

  await pick(page, "Shortest notice", "1 week");
  await pick(page, "How far ahead", "1 week");
  await expect(page.getByText("This has to be longer than the shortest notice.")).toBeVisible();
  await save(page).click();
  await expect(page.getByRole("combobox", { name: "How far ahead" })).toBeFocused();
  expect(run(`SELECT count(*) FROM mentor_availability WHERE mentor_id = '${id}'`).trim()).toBe("0");
  await pick(page, "How far ahead", "30 days");
  await save(page).click();
  await expect(saved(page)).toBeVisible();
  expect(run(`SELECT start_minute || '-' || end_minute FROM mentor_availability WHERE mentor_id = '${id}'`).trim()).toBe("1140-1260");
});

test("what isn't saved isn't lost, and a second tab never overwrites it", async ({ page }) => {
  test.setTimeout(90_000);
  const id = await newMentor(page);
  const other = await page.context().newPage();
  await other.goto(address);
  await add(page, "Monday");
  // A link asks first. They leave anyway, and the page offers the hours when they are back.
  await page.getByRole("navigation", { name: "Mentor pages" }).getByRole("link", { name: "My page" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Leave" }).click();
  await expect(title(page, "My mentor page")).toBeVisible();
  await page.getByRole("navigation", { name: "Mentor pages" }).getByRole("link", { name: "My hours" }).click();
  await page.getByRole("button", { name: "Use them" }).click();
  await expect(hours(page, "Monday")).toBeVisible();
  await save(page).click();
  await expect(saved(page)).toBeVisible();

  await add(other, "Tuesday");
  await save(other).click();
  await expect(other.getByText("This was changed somewhere else, maybe in another tab.").first()).toBeVisible();
  expect(run(`SELECT string_agg(day_of_week::text, ',') FROM mentor_availability WHERE mentor_id = '${id}'`).trim()).toBe("0");
});

test("a day and a week that are full have no free times, until a session is called off", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const id = await newMentor(page);
  const visitor = await browser.newContext();
  const starts = async () => {
    const { slots } = (await (await visitor.request.get(`/api/mentors/${id}/slots`)).json()) as { slots: { startsAt: string }[] };
    return slots.map(({ startsAt }) => startsAt);
  };
  /** The date in Jakarta. */
  const day = (start: string) => new Date(Date.parse(start) + 7 * 3_600_000).toISOString().slice(0, 10);
  await add(page, "Monday");
  await add(page, "Tuesday");
  await pick(page, "At most in a day", "1 session");
  await save(page).click();
  await expect(saved(page)).toBeVisible();
  const all = await starts();
  // A Monday with its Tuesday behind it.
  const monday = all.find((start) => new Date(`${day(start)}T12:00Z`).getUTCDay() === 1)!;
  const tuesday = new Date(Date.parse(`${day(monday)}T12:00Z`) + 86_400_000).toISOString().slice(0, 10);

  run(`INSERT INTO mentorship_bookings (mentor_id, student_id, starts_at, ends_at, purpose) SELECT '${id}', id, '${monday}', '${monday}'::timestamptz + interval '30 minutes', 'My grid' FROM members WHERE name = 'Wulan' LIMIT 1`);
  expect(await starts()).toEqual(all.filter((start) => day(start) !== day(monday)));
  // By the week, its Tuesday is full too, and the weeks after it aren't.
  await pick(page, "At most in a week", "1 session");
  await save(page).click();
  const left = all.filter((start) => ![day(monday), tuesday].includes(day(start)));
  await expect.poll(starts).toEqual(left);
  expect(left.length).toBeGreaterThan(5);
  await page.reload();
  await expect(page.getByRole("combobox", { name: "At most in a week" })).toContainText("1 session");
  run(`UPDATE mentorship_bookings SET status = 'cancelled' WHERE mentor_id = '${id}'`);
  expect(await starts()).toEqual(all);
  await visitor.close();
});

test("the page is sound in light, in dark and on a phone", async ({ page }) => {
  test.slow();
  await signIn(page, "Rina", address);
  await expect(hours(page, "Monday")).toBeVisible();
  for (const [mode, width] of [["light", 1280], ["dark", 1280], ["light", 390], ["dark", 320]] as const) {
    await showIn(page, mode);
    await page.setViewportSize({ width, height: 844 });
    await isSound(page, errors);
  }
});

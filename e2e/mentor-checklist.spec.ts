/** What a new mentor is told to do first. It makes people into mentors, so it runs in a throwaway stack only. */
import { expect, test, type Page } from "@playwright/test";
import { giveRole, inTestStack, isSound, run, showIn, signIn, signInAsNew, watchErrors } from "./helpers";

test.skip(!inTestStack && !process.env.MAY_CHANGE, "signs people in");
const errors = watchErrors();
/** Everyone in here is new, so no other test looks at them. */
const someone = () => `Start ${Math.random().toString(36).slice(2, 8)}`;
const heading = (page: Page) => page.getByRole("heading", { level: 2, name: "Before students can book you" });
const steps = (page: Page) => page.getByRole("listitem").filter({ hasText: /(Done|To do|If you want)$/ });
const step = (page: Page, name: string) => page.getByRole("main").getByRole("link", { name, exact: true });
const invited = (page: Page) => page.getByText("Students can ask you for a session once you have a mentor page.");
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();

async function newMentor(page: Page) {
  const name = someone();
  await signInAsNew(page, name);
  giveRole(name, "mentor");
  return name;
}

test("a new mentor is led from one step to the next, and the list goes when all is done", async ({ page }) => {
  test.setTimeout(90_000);
  const name = await newMentor(page);
  await page.goto("/my-courses");
  await expect(invited(page)).toBeVisible();
  await page.getByRole("link", { name: "See the first steps" }).click();
  await expect(heading(page)).toBeVisible();
  await expect(page.getByText("0 of 3 steps done")).toBeVisible();
  await expect(page.getByRole("link", { name: "See your page as everyone sees it" })).toHaveCount(0);

  await step(page, "Make my mentor page").click();
  await page.getByRole("textbox", { name: "Who you are, in one line" }).fill("Backend developer");
  await page.getByRole("textbox", { name: "More about you" }).fill("Bring your query.");
  await page.getByRole("textbox", { name: "Languages you speak in a session" }).fill("English");
  await press(page, "Save");
  await expect(page.getByText("Saved. Everyone can read it now.")).toBeVisible();
  // Without a topic it isn't done yet.
  await page.goto("/my-mentorship");
  await expect(page.getByText("0 of 3 steps done")).toBeVisible();
  await step(page, "Pick a topic on my mentor page").click();
  await page.getByRole("checkbox", { name: "Backend" }).click();
  await press(page, "Save");
  await expect(page.getByText("Saved. Everyone can read it now.")).toBeVisible();
  await page.goto("/my-mentorship");
  await expect(page.getByText("1 of 3 steps done")).toBeVisible();
  await expect(steps(page).first()).toHaveText(/^Make my mentor page\s*Done$/);

  await step(page, "Say when I have time").click();
  await press(page, "Add hours on Monday");
  await press(page, "Save");
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await page.goto("/my-mentorship");
  await expect(page.getByText("2 of 3 steps done")).toBeVisible();
  await step(page, "Open for new sessions").click();
  await page.getByRole("radio", { name: /^Open/ }).check();
  await press(page, "Save");
  await expect(page.getByText("Saved. Everyone can read it now.")).toBeVisible();
  await page.goto("/my-mentorship");
  await expect(page.getByRole("heading", { name: "Nobody has asked for a session yet" })).toBeVisible();
  await expect(heading(page)).toHaveCount(0);
  await page.getByRole("link", { name: "See your page as everyone sees it" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await page.goto("/my-courses");
  await expect(invited(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("someone who only writes hides the list for good, also when the first try gets no answer", async ({ page }) => {
  await newMentor(page);
  await page.goto("/my-mentorship");
  await page.route("**/checklist/dismiss", (route) => route.abort());
  await press(page, "Hide this list");
  await expect(page.getByText("so the list is still here", { exact: false })).toBeVisible();
  await page.unroute("**/checklist/dismiss");
  await press(page, "Hide this list");
  await expect(page.getByText("The list is gone.", { exact: false })).toBeVisible();
  await expect(heading(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "First make your mentor page" })).toBeVisible();
  await page.reload();
  await expect(heading(page)).toHaveCount(0);
  await page.goto("/my-courses");
  await expect(page.getByRole("heading", { level: 1, name: "My courses" })).toBeVisible();
  await expect(invited(page)).toHaveCount(0);
});

test("a suspended mentor gets no list, and one who has all of it neither", async ({ page }) => {
  await signIn(page, "Rina", "/my-mentorship");
  await expect(page.getByRole("heading", { level: 1, name: "My mentorship" })).toBeVisible();
  await expect(heading(page)).toHaveCount(0);
  await page.context().clearCookies();
  const name = await newMentor(page);
  run(`INSERT INTO mentor_profiles (member_id, headline, bio, time_zone, revision, suspended_at) SELECT id, 'New', 'New', 'UTC', 1, now() FROM members WHERE name = '${name}'`);
  await page.goto("/my-mentorship");
  await expect(page.getByText("An admin suspended your page", { exact: false })).toBeVisible();
  await expect(heading(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "See your page as everyone sees it" })).toHaveCount(0);
});

test("the list and its invitation are sound in light, in dark and on a phone", async ({ page }) => {
  await newMentor(page);
  for (const path of ["/my-mentorship", "/my-courses"]) {
    await page.goto(path);
    for (const [mode, width] of [["light", 1280], ["dark", 390], ["light", 320]] as const) {
      await showIn(page, mode);
      await page.setViewportSize({ width, height: 844 });
      await isSound(page, errors);
    }
  }
});

/** The first visit of a member: what they are asked, once, and where they end up. It signs new people in, so it runs in a throwaway stack only. */
import { expect, test, type Page } from "@playwright/test";
import { inTestStack, isSound, lateScript, openAccountMenu, run, showIn, topicId, watchErrors } from "./helpers";

test.skip(!inTestStack && !process.env.MAY_CHANGE, "signs people in");
const errors = watchErrors();
/** Everyone in here is new, so no other test looks at them. */
const someone = () => `New ${Math.random().toString(36).slice(2, 8)}`;
const kept = (name: string) =>
  JSON.parse(run(`SELECT json_build_object('zone', time_zone, 'asked', onboarded_at IS NOT NULL, 'topics', (SELECT coalesce(json_agg(t.name ORDER BY t.position), '[]') FROM member_interests i JOIN topics t ON t.id = i.topic_id WHERE i.member_id = members.id)) FROM members WHERE name = '${name}'`)) as { zone: string | null; asked: boolean; topics: string[] };
/** Presses the button on the sign-in page, as someone the practice server hasn't heard of. `as` is the same person a second time. */
async function arrive(page: Page, name: string, next: string, as = "") {
  await page.goto(`/sign-in?next=${encodeURIComponent(next)}`);
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page.getByLabel("Another name").fill(name);
  await page.getByLabel(/name you had before/).fill(as);
  await page.getByRole("button", { name: "Sign in with this name" }).click();
}
const welcome = (page: Page, name: string) => page.getByRole("heading", { level: 1, name: `Welcome, ${name}` });
const topic = (page: Page, name: string) => page.getByRole("checkbox", { name, exact: true });

test.use({ timezoneId: "Asia/Tokyo" });

test("a new member answers once, and goes on to where they were going", async ({ page }) => {
  const name = someone();
  const next = `/mentors?topic=${topicId("Design")}`;
  await arrive(page, name, next);
  await expect(welcome(page, name)).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Your time zone" })).toContainText("Tokyo (UTC+9)");
  await expect(page.getByRole("radio", { name: "Learn", exact: true })).toBeChecked();
  for (const picked of ["Design", "English"]) await topic(page, picked).click();
  await page.getByRole("button", { name: "Go on" }).click();
  await expect(page).toHaveURL(new URL(next, page.url()).href);
  expect(kept(name)).toEqual({ zone: "Asia/Tokyo", asked: true, topics: ["Design", "English"] });

  // Back doesn't lead there again, and neither does the address.
  await page.goBack();
  await expect(welcome(page, name)).toHaveCount(0);
  await page.goto("/onboarding?next=/privacy");
  await expect(page).toHaveURL(/\/privacy$/);
  // Signing in once more goes straight on.
  await page.context().clearCookies();
  await arrive(page, name, "/privacy", name);
  await expect(page).toHaveURL(/\/privacy$/);
  expect(errors).toEqual([]);
});

test("someone who wants to teach goes on to asking for it", async ({ page }) => {
  const name = someone();
  await arrive(page, name, "/");
  await page.getByRole("radio", { name: "Teach", exact: true }).click();
  await expect(topic(page, "Design")).toHaveCount(0);
  await page.getByRole("button", { name: "Go on" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Become a mentor" })).toBeVisible();
  expect(kept(name)).toEqual({ zone: "Asia/Tokyo", asked: true, topics: [] });
});

test("skipping keeps nothing, and they aren't asked again", async ({ page }) => {
  const name = someone();
  await arrive(page, name, "/kit");
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page).toHaveURL(/\/kit$/);
  expect(kept(name)).toEqual({ zone: null, asked: true, topics: [] });
});

test("no more than five topics, and what was chosen stays when the site doesn't answer", async ({ page }) => {
  const name = someone();
  await arrive(page, name, "/");
  await expect(welcome(page, name)).toBeVisible();
  const names = await page.getByRole("checkbox").evaluateAll((all) => all.map((one) => document.getElementById(one.getAttribute("aria-labelledby")!)!.textContent!));
  expect(names.length).toBeGreaterThan(5);
  for (const one of names.slice(0, 5)) await topic(page, one).click();
  await expect(topic(page, names[5]!)).toBeDisabled();
  await page.route("**/api/onboarding", (route) => route.abort());
  await page.getByRole("button", { name: "Go on" }).click();
  await expect(page.getByRole("main").getByText("The site didn't answer.", { exact: false })).toBeVisible();
  await expect(topic(page, names[4]!)).toBeChecked();
  expect(kept(name).asked).toBe(false);
  await page.unroute("**/api/onboarding");
  await page.getByRole("button", { name: "Go on" }).click();
  await expect(page).toHaveURL(new URL("/", page.url()).href);
  expect(kept(name).topics).toHaveLength(5);
});

test("nobody has to answer: the rest of the site is open, and a visitor is never asked", async ({ page }) => {
  await page.goto("/onboarding");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fonboarding$/);
  const name = someone();
  await arrive(page, name, "/");
  await expect(welcome(page, name)).toBeVisible();
  await page.getByRole("banner").getByRole("link", { name: "Catalog" }).click();
  await expect(page.getByRole("heading", { level: 1 })).not.toContainText("Welcome");
  await openAccountMenu(page);
  await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
});

test("the page is sound in light, in dark, on a phone, and before its script is there", async ({ page }) => {
  const name = someone();
  await arrive(page, name, "/");
  await expect(welcome(page, name)).toBeVisible();
  for (const [mode, width] of [["light", 1280], ["dark", 390], ["light", 320]] as const) {
    await showIn(page, mode);
    await page.setViewportSize({ width, height: 844 });
    await isSound(page, errors);
  }
  const letIn = await lateScript(page, "/onboarding");
  await expect(welcome(page, name)).toBeVisible();
  await letIn();
  await expect(page.getByRole("combobox", { name: "Your time zone" })).toContainText("Tokyo");
});

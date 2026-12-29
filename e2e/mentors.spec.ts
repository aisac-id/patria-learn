/** The list of mentors. It makes mentors of its own, so it runs in a throwaway stack only. */
import { expect, test, type Page } from "@playwright/test";
import { inTestStack, isSound, run, showIn, topicId, watchErrors } from "./helpers";

// MAY_CHANGE is for another copy of the site that may be thrown away, with sample-data.sql in it.
test.skip(!inTestStack && !process.env.MAY_CHANGE, "makes mentors");
const errors = watchErrors();
/** In the name of everyone made here, so a search for it finds nobody else's mentors. No digits: a search for "1" would find them all. */
const mark = `list${Math.random().toString(36).slice(2, 8).replace(/\d/g, "x")}`;
/** Twenty-six mentors: every second one open, the first three in Mobile. One more is suspended. */
test.beforeAll(() => {
  run(`INSERT INTO members (id, name, email, role) SELECT '${mark}-' || n, 'Mentor ' || n || ' ${mark}', '${mark}-' || n || '@practice.example', 'mentor' FROM generate_series(1, 27) n`);
  run(`INSERT INTO mentor_profiles (member_id, headline, bio, languages, time_zone, open_for_sessions, suspended_at)
    SELECT '${mark}-' || n, 'Number ' || n, 'About me', '{Indonesian}', 'Asia/Jakarta', n % 2 = 0, CASE WHEN n = 27 THEN now() END FROM generate_series(1, 27) n`);
  run(`INSERT INTO mentor_topics (mentor_id, topic_id) SELECT '${mark}-' || n, ${topicId("Mobile")} FROM generate_series(1, 3) n`);
});
test.afterAll(() => {
  run(`DELETE FROM members WHERE id LIKE '${mark}-%'`);
});

const names = (page: Page) => page.locator("article:visible h3").allTextContents();
const result = (page: Page) => page.getByRole("main").getByRole("heading", { level: 2 });
const topic = (page: Page, name: string) => page.getByRole("navigation", { name: "Topics" }).getByRole("link", { name: new RegExp(`^${name}\\s*\\d*$`) });
const show = async (page: Page, name: "Everyone" | "Only open") => {
  await page.locator("details").filter({ has: page.locator('nav[aria-label="Which mentors"]') }).locator("summary").click();
  await page.getByRole("navigation", { name: "Which mentors" }).getByRole("link", { name }).click();
};

test("a visitor finds a mentor by topic and opens their page", async ({ page }) => {
  await page.goto("/");
  const link = page.getByRole("navigation", { name: "Site" }).getByRole("link", { name: "Mentors" });
  await link.click();
  await expect(page.getByRole("heading", { level: 1, name: "Mentors", exact: true })).toBeVisible();
  await expect(page).toHaveTitle("Mentors · Patria Learn");
  await expect(link).toHaveAttribute("aria-current", "page");
  await topic(page, "Design").click();
  await expect(page).toHaveURL(new RegExp(`/mentors\\?topic=${topicId("Design")}$`));
  await expect(page).toHaveTitle("Design mentors · Patria Learn");
  await expect(result(page)).toContainText("in Design");
  expect(await names(page)).toEqual(expect.arrayContaining(["Rina", "Sekar"]));
  expect(await names(page)).not.toContain("Bayu");
  const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Rina", exact: true }) });
  await expect(card).toContainText("Open for sessions");
  await expect(card).toContainText("3 courses");
  for (const [mode, width] of [["light", 1280], ["dark", 1280], ["light", 390], ["dark", 320]] as const) {
    await showIn(page, mode);
    await page.setViewportSize({ width, height: 844 });
    await isSound(page, errors);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await card.getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name: "Rina" })).toBeVisible();
  // The way back is on top of the page.
  await page.getByRole("main").getByRole("link", { name: "Mentors", exact: true }).click();
  await expect(page).toHaveURL(/\/mentors$/);
});

test("without JavaScript it is searched and narrowed too, and one choice keeps the others", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL });
  await page.goto("/mentors");
  await topic(page, "Mobile").click();
  const search = page.getByRole("main").getByRole("searchbox", { name: "Search mentors" });
  await search.fill(mark);
  await search.press("Enter");
  await expect(result(page)).toHaveText(`3 mentors in Mobile for “${mark}”`);
  // Who is open first.
  expect(await names(page)).toEqual([`Mentor 2 ${mark}`, ...(await names(page)).slice(1)]);
  await show(page, "Only open");
  await expect(result(page)).toHaveText(`1 mentor open for sessions in Mobile for “${mark}”`);
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ topic: String(topicId("Mobile")), q: mark, only: "open" });
  // And a new search keeps both.
  await expect(search).toHaveValue(mark);
  await search.press("Enter");
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ topic: String(topicId("Mobile")), q: mark, only: "open" });
  await topic(page, "All topics").click();
  await expect(result(page)).toHaveText(`13 mentors open for sessions for “${mark}”`);
  await page.getByRole("link", { name: "Show all mentors" }).click();
  await expect(page).toHaveURL(/\/mentors$/);
  await page.close();
});

test("each choice says how many mentors it shows, and nobody who is suspended is among them", async ({ page }) => {
  for (const start of [`/mentors?q=${mark}`, `/mentors?q=${mark}&only=open`, `/mentors?q=${mark}&topic=${topicId("Mobile")}`]) {
    await page.goto(start);
    const choices = await page.locator('nav[aria-label="Topics"] a, nav[aria-label="Which mentors"] a').evaluateAll((all) => all.map((one) => ({ href: (one as HTMLAnchorElement).href, count: Number(/(\d+)$/.exec(one.textContent!)?.[1]) })));
    expect(choices.length).toBeGreaterThan(5);
    for (const { href, count } of choices) {
      await page.goto(href);
      const said = await result(page).textContent();
      expect(Number(/^(\d+) mentor/.exec(said!)?.[1] ?? 0), href).toBe(count);
    }
  }
  await page.goto(`/mentors?q=27+${mark}`);
  await expect(page.getByText(`No mentor matches “27 ${mark}”.`)).toBeVisible();
});

test("a long list comes in pages", async ({ page }) => {
  await page.goto(`/mentors?q=${mark}`);
  await expect(result(page)).toHaveText(`26 mentors for “${mark}”`);
  const first = await names(page);
  expect(first.length).toBe(24);
  await page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Page 2", exact: true }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect.poll(async () => (await names(page)).length).toBe(2);
  expect(new Set([...first, ...(await names(page))]).size).toBe(26);
  await page.goto(`/mentors?q=${mark}&page=99`);
  expect((await names(page)).length).toBe(2);
});

test("nothing found says why, and leads on", async ({ page }) => {
  await page.goto(`/mentors?q=1+${mark}&topic=${topicId("Mobile")}&only=open`);
  await expect(result(page)).toHaveText(`Of the mentors who match “1 ${mark}”, nobody is open for sessions now.`);
  await page.getByRole("link", { name: "Show 1 mentor who is closed" }).click();
  await expect.poll(() => names(page)).toEqual([`Mentor 1 ${mark}`]);
  await page.goto(`/mentors?q=20+${mark}&topic=${topicId("Mobile")}`);
  await expect(result(page)).toHaveText(`No mentor matches “20 ${mark}” here.`);
  await isSound(page, errors);
  await page.getByRole("link", { name: "Search all topics: 1 mentor" }).click();
  await expect.poll(() => names(page)).toEqual([`Mentor 20 ${mark}`]);
  await page.goto(`/mentors?q=nobody${mark}`);
  await page.getByRole("link", { name: "Clear search" }).click();
  await expect(page).toHaveURL(/\/mentors$/);
  for (const address of ["/mentors?topic=999999", "/mentors?topic=x", "/mentors?topic="]) expect((await page.goto(address))?.status(), address).toBe(404);
});

test("a topic has an address of its own, and a search is never in a link preview", async ({ request, baseURL }) => {
  const read = async (path: string) => {
    const body = await (await request.get(path)).text();
    return { canonical: /<link rel="canonical" href="([^"]*)"/.exec(body)?.[1]?.replaceAll("&amp;", "&"), shared: /<meta property="og:title" content="([^"]*)"/.exec(body)?.[1], title: /<title>([^<]*)/.exec(body)?.[1] };
  };
  const design = `/mentors?topic=${topicId("Design")}`;
  expect(await read(design)).toEqual({ canonical: new URL(design, baseURL).href, shared: "Design mentors", title: "Design mentors · Patria Learn" });
  expect((await read(`${design}&only=open`)).canonical).toBe(new URL(design, baseURL).href);
  expect(await read(`/mentors?q=buy+this&page=2`)).toEqual({ canonical: new URL("/mentors", baseURL).href, shared: "Mentors", title: "Search mentors: buy this · Patria Learn" });
});

test("on a phone, where the header has no links, the footer leads there", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });
  await page.goto("/privacy");
  await expect(page.getByRole("navigation", { name: "Site" })).toBeHidden();
  await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Mentors" }).tap();
  await expect(page.getByRole("heading", { level: 1, name: "Mentors", exact: true })).toBeVisible();
  // Beside the search, the longest choice still fits on the narrowest phone.
  await page.setViewportSize({ width: 320, height: 800 });
  await show(page, "Only open");
  await expect(page).toHaveURL(/only=open/);
  const chosen = page.locator("summary").getByText("Only open", { exact: true });
  expect(await chosen.evaluate((words) => words.scrollWidth <= words.clientWidth)).toBe(true);
  await page.close();
});

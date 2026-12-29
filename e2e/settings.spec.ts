/** What a member sets for themselves, and what their mentor sees of it. It makes up members, so only in the test stack. */
import { expect, test, type Page } from "@playwright/test";
import { inTestStack, isSound, openAccountMenu, run, showIn, signIn, signInAsNew, watchErrors } from "./helpers";

test.skip(!inTestStack && !process.env.MAY_CHANGE, "changes what is on the site");

const errors = watchErrors();
const someone = () => `Set ${Math.random().toString(36).slice(2, 8)}`;
const field = (page: Page, name: string) => page.getByRole("textbox", { name });
const save = (page: Page) => page.getByRole("button", { name: "Save", exact: true }).click();
const saved = (page: Page) => expect(page.getByText("Saved.", { exact: true })).toBeVisible();

test("a member sets it all from the menu, finds it again, and a wrong link is named", async ({ page }) => {
  const name = someone();
  await signInAsNew(page, name);
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  for (const mode of ["light", "dark"] as const) {
    await showIn(page, mode);
    await isSound(page, errors);
  }

  await page.getByRole("combobox", { name: "Your time zone" }).click();
  await page.getByRole("option", { name: /^Tokyo/ }).click();
  await page.getByRole("checkbox", { name: "Design", exact: true }).click();
  await field(page, "What you do now").fill("CS student");
  await field(page, "What you want to reach").fill("A first job.\n\nAnd CSS.");
  await field(page, "GitHub").fill("not a link");
  await page.getByRole("radio", { name: "Send none" }).click();
  await save(page);
  await expect(field(page, "GitHub")).toBeFocused();
  await expect(page.getByText("This isn't a link.")).toBeVisible();
  await isSound(page, errors);
  await field(page, "GitHub").fill("github.com/someone");
  await save(page);
  await saved(page);

  await page.reload();
  await expect(page.getByRole("combobox", { name: "Your time zone" })).toContainText("Tokyo");
  await expect(page.getByRole("checkbox", { name: "Design", exact: true })).toBeChecked();
  await expect(field(page, "What you want to reach")).toHaveValue("A first job.\n\nAnd CSS.");
  await expect(field(page, "GitHub")).toHaveValue("https://github.com/someone");
  await expect(page.getByRole("radio", { name: "Send none" })).toBeChecked();
  expect(errors).toEqual([]);
});

test("a change that isn't saved is asked about, and offered again", async ({ page }) => {
  await signInAsNew(page, someone());
  await page.goto("/settings");
  await field(page, "What you do now").fill("Not saved");
  await page.getByRole("navigation", { name: "Site" }).getByRole("link", { name: "Mentors" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Leave", exact: true }).click();
  await expect(page).toHaveURL(/\/mentors$/);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Use them" }).click();
  await expect(field(page, "What you do now")).toHaveValue("Not saved");
  await save(page);
  await saved(page);
});

test("a mentor reads it next to the session, and the student's own list doesn't have it", async ({ page, browser }) => {
  const name = someone();
  await signInAsNew(page, name);
  await page.goto("/settings");
  await field(page, "What you do now").fill("Career switcher");
  await field(page, "Portfolio").fill("example.org/me");
  await save(page);
  await saved(page);
  // Far ahead, so it is in nobody's way.
  run(`INSERT INTO mentorship_bookings (mentor_id, student_id, starts_at, ends_at, purpose) SELECT 'sample-rina', id, now() + interval '200 days', now() + interval '200 days 30 minutes', 'About ${name}' FROM members WHERE name = '${name}'`);
  try {
    await page.goto("/my-sessions");
    await expect(page.getByText(`About ${name}`)).toBeVisible();
    await expect(page.getByText("Career switcher")).toHaveCount(0);
    const other = await (await browser.newContext()).newPage();
    await signIn(other, "Rina", "/my-mentorship");
    const about = other.locator("details").filter({ hasText: name });
    await expect(about.getByText("Career switcher")).toBeHidden();
    await about.locator("summary").click();
    await expect(about.getByText("Career switcher")).toBeVisible();
    await expect(about.getByRole("link", { name: "Portfolio" })).toHaveAttribute("href", "https://example.org/me");
    await expect(other.getByText("@")).toHaveCount(0);
    await other.setViewportSize({ width: 320, height: 800 });
    await isSound(other, errors);
    await other.close();
  } finally {
    run(`DELETE FROM mentorship_bookings WHERE purpose = 'About ${name}'`);
  }
});

test("someone deletes their account by typing a word, and is a stranger after that, also on another device", async ({ page, browser }) => {
  const name = someone();
  await signInAsNew(page, name);
  const phone = await browser.newPage();
  await signInAsNew(phone, name);
  run(`INSERT INTO mentorship_bookings (mentor_id, student_id, starts_at, ends_at, purpose) SELECT 'sample-rina', id, now() + interval '201 days', now() + interval '201 days 30 minutes', 'Of ${name}' FROM members WHERE name = '${name}'`);
  await page.goto("/settings");
  await expect(page.getByText("You have 1 session ahead.", { exact: true })).toBeVisible();
  // What isn't saved doesn't hold it up.
  await field(page, "What you do now").fill("Leaving");
  await page.getByRole("button", { name: "Delete my account" }).click();
  const dialog = page.getByRole("alertdialog");
  const button = dialog.getByRole("button", { name: "Delete for good" });
  await expect(button).toBeDisabled();
  await isSound(page, errors);
  await dialog.getByRole("textbox").fill("delete it");
  await expect(button).toBeDisabled();
  await dialog.getByRole("textbox").fill("Delete");
  await button.click();
  await page.waitForURL((url) => url.pathname === "/");
  await expect(page.getByRole("banner").getByText("Sign in", { exact: true })).toBeVisible();
  expect(run(`SELECT (SELECT count(*) FROM members WHERE name = '${name}') + (SELECT count(*) FROM mentorship_bookings WHERE purpose = 'Of ${name}')`).trim()).toBe("0");
  expect(await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith("patria:")))).toEqual([]);
  await phone.goto("/my-learning");
  await expect(phone).toHaveURL(/\/sign-in/);
  await phone.close();
});

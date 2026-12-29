import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import type { settings } from "../../server/settings";
import PrivacyPage from "./page";

// The quick tests don't know `@/`, so what the page takes from there is given here.
const given = vi.hoisted(() => ({ settings: vi.fn() }));
vi.mock("@/server/settings", () => given);
vi.mock("@/server/link-tags", () => ({ pageTags: vi.fn() }));
vi.mock("@/site", () => import("../../site"));
vi.mock("next/server", () => ({ connection: async () => {} }));

const read = async (SMTP_HOST: string) => {
  given.settings.mockReturnValue({ CONTACT_EMAIL: "", SMTP_HOST } satisfies Partial<ReturnType<typeof settings>>);
  return renderToStaticMarkup(await PrivacyPage());
};

test("the page tells about mail, and names the mail server, only when there is one", async () => {
  const none = await read("");
  expect(none).toContain("your email address, so we know which account is yours. Other members");
  expect(none).not.toMatch(/mail server|send you a mail/);
  const some = await read("smtp.example.org");
  for (const words of ["and to write to you about your sessions", "We send you a mail when", "The mail server smtp.example.org"]) expect(some).toContain(words);
});

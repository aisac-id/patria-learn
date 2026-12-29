/** What is typed on the settings page, and what still has to change in it. The server checks the same again. */
import type { Changed } from "../../change";
import { limits } from "../../limits";
import type { MySettings } from "../../server/account";
import { cleanLine } from "../../text";
import { webAddress } from "../../web-address";

export type Fields = Omit<MySettings, "topics" | "revision"> & { topics: number[] };
export const toFields = ({ topics, revision: _, ...rest }: MySettings): Fields => ({ ...rest, topics: topics.map(({ id }) => id) });

/** The links, in the order they stand on the page. */
export const links = [
  { name: "github", label: "GitHub" },
  { name: "linkedin", label: "LinkedIn" },
  { name: "portfolio", label: "Portfolio" },
] as const;

export function wrong(fields: Fields): Partial<Record<keyof Fields, string>> {
  const found: Partial<Record<keyof Fields, string>> = {};
  for (const { name } of links) {
    if (!cleanLine(fields[name])) continue;
    const address = webAddress(fields[name]);
    if (!address) found[name] = "This isn't a link. Copy it from your browser's address bar, or leave the field empty.";
    else if (address.length > limits.link) found[name] = `This link is too long. It has at most ${limits.link} letters.`;
  }
  return found;
}

const many = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;
/** What others still count on, as a sentence. Undefined when it is nothing. */
export function aheadWords({ sessions, group }: { sessions: number; group: number }) {
  const all = [sessions && many(sessions, "session"), group && many(group, "group session")].filter(Boolean);
  return all.length ? `You have ${all.join(" and ")} ahead.` : undefined;
}

/** Why the account is still there, as far as we know. */
export function deleteNo(why: Extract<Changed<object>, { ok: false }>["why"]) {
  switch (why) {
    case "offline":
      return "The site didn't answer, so we can't tell whether it worked. Reload the page to see.";
    case "signed-out":
      return "Nothing was deleted now: you're signed out. Reload the page to sign in again.";
    case "other-site":
      return "Nothing was deleted. This page was opened at another address than the site's own.";
    default:
      return "Nothing was deleted. Something went wrong. Try again.";
  }
}

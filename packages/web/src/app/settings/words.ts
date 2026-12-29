/** What is typed on the settings page, and what still has to change in it. The server checks the same again. */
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

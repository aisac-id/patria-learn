/** Between what is stored of what a mentor offers and what the kit's editor shows. */
import type { SessionType } from "@patria/platform-kit/parts/session-type-editor";
import type { Offered } from "../../../server/session-types";

export type Stored = Offered & { active: boolean };
/** `id` is null until the server has it. */
export type Typed = SessionType & { id: number | null };
/** What the page saves, and what the tab keeps until then. */
export type Fields = { types: Typed[] };

/** The same ones always get the same keys, so the server and the browser draw the same. */
export const toFields = (types: Stored[]): Fields => ({ types: types.map(({ id, title, description, minutes, intake, active }) => ({ key: String(id), id, title, description, minutes, intake, active })) });

/** With the numbers that the server gave the new ones since, by their keys. Without them, the next save would add them again. */
export const withIds = ({ types }: Fields, ids: ReadonlyMap<string, number>): Fields => ({ types: types.map((type) => (type.id === null && ids.has(type.key) ? { ...type, id: ids.get(type.key)! } : type)) });

/** Whether two say the same, whatever numbers and keys they have. */
export function sameWords(one: Fields, other: Fields) {
  const said = ({ types }: Fields) => JSON.stringify(types.map(({ title, description, minutes, intake, active }) => [title.trim(), description.trim(), minutes, intake.trim(), active]));
  return said(one) === said(other);
}

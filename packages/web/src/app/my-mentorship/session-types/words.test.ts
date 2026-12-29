import { expect, test } from "vitest";
import { sameWords, toFields, withIds, type Stored } from "./words";

const stored: Stored[] = [
  { id: 4, title: "Code review", description: "", minutes: 30, intake: "The link", active: true },
  { id: 2, title: "A question", description: "Any", minutes: 15, intake: "", active: false },
];

test("each one gets a key of its own, and the order stays", () => {
  expect(toFields(stored).types.map(({ key, id }) => [key, id])).toEqual([["4", 4], ["2", 2]]);
});

test("a new one gets the number the server gave it, and the others keep theirs", () => {
  const added = { types: [...toFields(stored).types, { ...toFields(stored).types[0]!, key: "new-1", id: null }, { ...toFields(stored).types[0]!, key: "new-2", id: null }] };
  expect(withIds(added, new Map([["new-1", 9], ["4", 77]])).types.map(({ id }) => id)).toEqual([4, 2, 9, null]);
});

test("the same words are the same, also under another number and before the server cut the spaces off", () => {
  const typed = toFields(stored);
  const [first, second] = typed.types as [(typeof typed.types)[0], (typeof typed.types)[0]];
  expect(sameWords(typed, { types: [{ ...first, id: null, key: "new-1", title: " Code review " }, second] })).toBe(true);
  expect(sameWords(typed, { types: [second, first] })).toBe(false);
  expect(sameWords(typed, { types: [first, { ...second, active: true }] })).toBe(false);
});

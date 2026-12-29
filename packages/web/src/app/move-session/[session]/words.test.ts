import { expect, test } from "vitest";
import { limits } from "../../../limits";
import { cantMove, listOf, moveNo, movesLeft, whatHappens } from "./words";

test("each of the two goes back to their own list", () => {
  expect([listOf("mentor").href, listOf("student").href]).toEqual(["/my-mentorship", "/my-sessions"]);
});

test("what they had agreed on isn't agreed on any more", () => {
  expect(whatHappens({ other: "Rina", confirmed: true })).toContain("isn't confirmed any more, until Rina says yes");
  expect(whatHappens({ other: "Rina", confirmed: false })).not.toContain("confirmed");
});

test("only the last time says so", () => {
  expect([movesLeft(limits.sessionMoves), movesLeft(1)]).toEqual([undefined, "This is the last time this session can be moved."]);
});

test("each reason why it can't be moved has its own words, and a student doesn't read why a mentor can't", () => {
  const at = { closed: false, left: 1, mentor: "Rina", by: "student" } as const;
  const all = [cantMove(at), cantMove({ ...at, left: 0 }), cantMove({ ...at, closed: true }), cantMove({ ...at, closed: true, by: "mentor" })];
  expect(new Set(all).size).toBe(all.length);
  expect(cantMove({ ...at, closed: true })).toBe("Rina can't agree on a new time now. You can still cancel the session.");
});

test("each no has its own words", () => {
  const all = ["slot-taken", "changed", "closed", "gone", "invalid", "offline", "signed-out", "other-site", "failed"] as const;
  expect(new Set(all.map(moveNo)).size).toBe(all.length);
});

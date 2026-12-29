/** Where a booked session can go from the state it is in, and by whom. docs/decisions/019-mentorship-booking.md has the table. */
import { limits } from "./limits";
import type { bookingStates } from "./server/db/schema";

type State = (typeof bookingStates)[number];
/** Which of its two people someone is. */
export type Side = "student" | "mentor";
type Session = {
  status: State;
  startsAt: Date;
  endsAt: Date;
  /** Who picked its time: the student who asked, until someone moves it. The other one says yes to it. */
  pickedBy: Side;
  /** How often it was moved. */
  moves: number;
  /** When the mentor said that the student didn't come. */
  missedAt: Date | null;
};

/** Whether a request got no answer before its time started. Nothing leads out of that. */
export const isLate = ({ status, startsAt }: Pick<Session, "status" | "startsAt">, now: Date) => status === "pending" && startsAt <= now;

/** What a member does with a session. All but "agreed", "moved", "missed" and "noted" are the state it has then. */
export type Step = Exclude<State, "pending"> | "agreed" | "moved" | "missed" | "noted";
/** Only the student agrees, and only the mentor does the rest of what isn't for both. */
export const onlyFor = (step: Step): Side | undefined => (step === "agreed" ? "student" : step === "cancelled" || step === "moved" ? undefined : "mentor");

export function canBecome(step: Step, session: Session, by: Side, now: Date) {
  const { status, startsAt, endsAt, pickedBy, moves, missedAt } = session;
  if ((onlyFor(step) ?? by) !== by) return false;
  const waits = status === "pending" && !isLate(session, now);
  if (step === "confirmed" || step === "agreed" || step === "declined") return waits && pickedBy !== by;
  if (step === "cancelled") return waits || (status === "confirmed" && endsAt > now);
  if (step === "moved") return (waits || (status === "confirmed" && startsAt > now)) && moves < limits.sessionMoves;
  if (step === "missed") return status === "confirmed" && endsAt <= now && !missedAt;
  if (step === "noted") return status === "completed" || (status === "confirmed" && startsAt <= now && !missedAt);
  // Also one that was marked as missed by mistake.
  return status === "confirmed" && startsAt <= now;
}

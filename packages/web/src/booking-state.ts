/** Where a booked session can go from the state it is in. docs/decisions/019-mentorship-booking.md has the table. */
import type { bookingStates } from "./server/db/schema";

type State = (typeof bookingStates)[number];
type Session = { status: State; startsAt: Date; endsAt: Date };

/** Whether a request got no answer before its time started. Nothing leads out of that. */
export const isLate = ({ status, startsAt }: Session, now: Date) => status === "pending" && startsAt <= now;

export function canBecome(to: Exclude<State, "pending">, session: Session, now: Date) {
  const { status, startsAt, endsAt } = session;
  const waits = status === "pending" && !isLate(session, now);
  if (to === "confirmed" || to === "declined") return waits;
  if (to === "cancelled") return waits || (status === "confirmed" && endsAt > now);
  return status === "confirmed" && startsAt <= now;
}

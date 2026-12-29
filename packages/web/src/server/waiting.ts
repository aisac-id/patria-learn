/** What waits for a mentor: the number next to "My mentorship", and on its pages. */
import { waitingRequests } from "./booking-states";
import type { Member } from "./permissions";
import { waitingQuestions } from "./questions";

export async function waitingFor(member: Member, now = new Date()) {
  const [sessions, questions] = await Promise.all([waitingRequests(member, now), waitingQuestions(member)]);
  return { sessions, questions };
}
export type Waiting = Awaited<ReturnType<typeof waitingFor>>;

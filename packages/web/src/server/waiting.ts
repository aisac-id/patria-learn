/** What waits for a mentor: the number next to "My mentorship", and on its pages. */
import { waitingRequests } from "./booking-states";
import type { Member } from "./permissions";
import { waitingQuestions } from "./questions";
import { waitingWork } from "./work";

export async function waitingFor(member: Member, now = new Date()) {
  const [sessions, questions, work] = await Promise.all([waitingRequests(member, now), waitingQuestions(member), waitingWork(member)]);
  return { sessions, questions, work };
}
export type Waiting = Awaited<ReturnType<typeof waitingFor>>;

import { Section } from "@patria/platform-kit/parts/section";
import { TextLink } from "@patria/platform-kit/parts/text-link";
import type { upcomingGroupSessions } from "@/server/group-sessions";
import { Rows } from "./rows";

/** On a page about something else, only the next few. */
const few = 3;

type Props = {
  title: string;
  found: Awaited<ReturnType<typeof upcomingGroupSessions>>;
  /** Where all of them are. */
  all: string;
  zone: string;
  /** Says who the mentor is, where it may be another than the page's. */
  mentors?: boolean;
};

/** The next sessions for many of a mentor, or about a course. Nothing when there are none. */
export function GroupSessions({ title, found: { sessions, total }, all, zone, mentors }: Props) {
  if (!total) return null;
  return (
    <Section title={title} action={total > few && <TextLink alone href={all}>{`All ${total} group sessions`}</TextLink>}>
      <Rows label={title} sessions={sessions.slice(0, few)} zone={zone} now={new Date()} oneMentor={!mentors} />
    </Section>
  );
}

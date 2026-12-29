"use client";

import { GroupSessionHeader } from "@patria/platform-kit/parts/group-session-header";
import type { ReactNode } from "react";
import { coursePath, groupSessionApi, groupSessionsPath, mentorPath } from "@/address";
import type { groupSession } from "@/server/group-sessions";
import { zoneName } from "@/time-zone";
import { useZone } from "@/use-zone";
import { isAhead, seatsSaid } from "../../group-sessions/words";
import { sessionTime } from "../../mentors/[mentor]/times";

type Props = { session: NonNullable<Awaited<ReturnType<typeof groupSession>>>; now: Date; /** Whether the list has a filter for its topic. */ topicListed: boolean; action: ReactNode };

/** What the session is, in the time zone of whoever looks. */
export function Header({ session, now, topicListed, action }: Props) {
  const { id, title, description, startsAt, endsAt, timeZone, mentor, shown, topic, course, status, own, seat, link } = session;
  const zone = useZone(timeZone);
  const ahead = isAhead(session, now);
  return (
    <GroupSessionHeader
      title={title}
      description={description}
      {...sessionTime(+startsAt, +endsAt, zone)}
      zone={zoneName(zone, now)}
      mentor={{ name: mentor.name, href: shown ? mentorPath(mentor.id) : undefined }}
      topic={topic ? { name: topic.name, href: topicListed ? groupSessionsPath({ topic: topic.id }) : undefined } : undefined}
      course={course ? { name: course.title, href: coursePath(course) } : undefined}
      seats={ahead ? seatsSaid(session) : undefined}
      state={status === "scheduled" ? undefined : status}
      callHref={link || undefined}
      calendarHref={ahead && (own || seat) ? `${groupSessionApi(id)}/calendar.ics` : undefined}
      action={action}
    />
  );
}

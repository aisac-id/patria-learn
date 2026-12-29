import type { ReactNode } from "react";
import { Facts, type Fact } from "#lib/facts";
import Link from "#lib/link";
import { CallLinks } from "#lib/session-bits";
import { cn } from "#lib/utils";
import { SessionState } from "#parts/session-state";

type Named = { name: string; href?: string };

export type GroupSessionHeaderProps = {
  title: string;
  /** What it is about, in the mentor's words. Its line breaks stay. */
  description?: string;
  /** Such as "Thursday, 14 January 2027". */
  day: string;
  /** Such as "19:00 to 20:30". */
  time: string;
  /** The time zone in words, such as "Jakarta (UTC+7)". */
  zone: string;
  mentor: Named;
  topic?: Named;
  course?: Named;
  /** Such as "3 of 20 seats left". */
  seats?: string;
  /** Only once it was called off or took place. */
  state?: "cancelled" | "completed";
  callHref?: string;
  calendarHref?: string;
  /** What to do, such as a button "Take a seat". */
  action?: ReactNode;
};

/** What a session of one mentor with many is about, when it is, and what to do next. It draws the page's h1. */
export function GroupSessionHeader({ title, description, day, time, zone, mentor, topic, course, seats, state, callHref, calendarHref, action }: GroupSessionHeaderProps) {
  const named = ({ name, href }: Named) =>
    href ? (
      <Link href={href} className="rounded-sm py-0.5 underline underline-offset-[3px] hover:text-foreground">
        <bdi>{name}</bdi>
      </Link>
    ) : (
      <bdi>{name}</bdi>
    );
  const facts: Fact[] = [
    ["Day", day],
    ["Time", `${time}, ${zone}`],
    ["Mentor", named(mentor)],
    ...(topic ? [["Topic", named(topic)] satisfies Fact] : []),
    ...(course ? [["Course", named(course)] satisfies Fact] : []),
    ...(seats ? [["Seats", seats] satisfies Fact] : []),
  ];
  return (
    <div className="flex min-w-0 flex-col items-start gap-3 min-[64rem]:gap-3.5">
      {/* A very long title steps down a size, as a course's does. */}
      <h1 dir="auto" className={cn("max-w-full self-stretch wrap-anywhere", [...title].length > 70 ? "text-h2" : "text-title")}>
        {title}
      </h1>
      {state && <SessionState state={state} />}
      <Facts facts={facts} />
      <CallLinks callHref={callHref} calendarHref={calendarHref} which={title} />
      {action && <div className="mt-2 flex w-full min-w-0 flex-col items-start gap-3">{action}</div>}
      {description && (
        <p dir="auto" className="mt-2 max-w-[62ch] self-stretch text-read whitespace-pre-line wrap-anywhere">
          {description}
        </p>
      )}
    </div>
  );
}

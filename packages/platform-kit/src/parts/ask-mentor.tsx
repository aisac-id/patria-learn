import type { ReactNode } from "react";
import { buttonClasses } from "#lib/button-classes";
import Link from "#lib/link";
import { Avatar } from "#parts/avatar";

export type AskMentorProps = {
  /** Who wrote the lesson. */
  name: string;
  /** The button that asks them a question here, for everyone to read. */
  ask?: ReactNode;
  /** Where a session about this lesson is asked for, while they take sessions. */
  href?: string;
};

/** Under a lesson: its author can help. Quiet, because most readers go on to the next lesson. */
export function AskMentor({ name, ask, href }: AskMentorProps) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border bg-card p-4 text-card-foreground print:hidden">
      <Avatar name={name} decorative />
      <div className="min-w-0 flex-[1_1_14rem]">
        <p className="font-semibold">Stuck on this lesson?</p>
        <p className="text-muted-foreground wrap-anywhere">
          {ask ? "Ask" : "Talk about it with"} <bdi>{name}</bdi>, who wrote it{ask && href ? ", here or in a call" : ""}. It is free.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {ask}
        {href && (
          <Link href={href} className={buttonClasses({ size: "sm" })}>
            <span>
              Book a session<span className="sr-only">{` with ${name} about this lesson`}</span>
            </span>
          </Link>
        )}
      </div>
    </div>
  );
}

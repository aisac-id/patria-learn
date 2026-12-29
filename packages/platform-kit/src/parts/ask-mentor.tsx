import { buttonClasses } from "#lib/button-classes";
import Link from "#lib/link";
import { Avatar } from "#parts/avatar";

export type AskMentorProps = {
  /** Who wrote the lesson, and takes sessions now. */
  name: string;
  /** Where a session about this lesson is asked for. */
  href: string;
};

/** Under a lesson: its author can explain it in a call. Quiet, because most readers go on to the next lesson. */
export function AskMentor({ name, href }: AskMentorProps) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border bg-card p-4 text-card-foreground print:hidden">
      <Avatar name={name} decorative />
      <div className="min-w-0 flex-[1_1_14rem]">
        <p className="font-semibold">Stuck on this lesson?</p>
        <p className="text-muted-foreground wrap-anywhere">
          Talk about it with <bdi>{name}</bdi>, who wrote it. It is free.
        </p>
      </div>
      <Link href={href} className={buttonClasses({ size: "sm" })}>
        <span>
          Book a session<span className="sr-only">{` with ${name} about this lesson`}</span>
        </span>
      </Link>
    </div>
  );
}

import type { ReactNode } from "react";
import { Facts, type Fact } from "#lib/facts";
import Link from "#lib/link";
import { cn } from "#lib/utils";

type Named = { name: string; href?: string };

export type AssignmentHeaderProps = {
  title: string;
  course: Named;
  /** Who wrote it. */
  author: Named;
  /** Where in the course it comes, such as "After the chapter “Layout”". */
  place: string;
  /** What to build. Plain text whose line breaks stay. */
  instructions: string;
  /** What to do, such as a button. */
  action?: ReactNode;
};

/** Something small to build: where it belongs, and what to do. It draws the page's h1. */
export function AssignmentHeader({ title, course, author, place, instructions, action }: AssignmentHeaderProps) {
  const named = ({ name, href }: Named) =>
    href ? (
      <Link href={href} className="rounded-sm py-0.5 underline underline-offset-[3px] hover:text-foreground">
        <bdi>{name}</bdi>
      </Link>
    ) : (
      <bdi>{name}</bdi>
    );
  const facts: Fact[] = [
    ["Course", named(course)],
    ["Author", named(author)],
    ["Place", place],
  ];
  return (
    <div className="flex min-w-0 flex-col items-start gap-3 min-[64rem]:gap-3.5">
      {/* A very long title steps down a size, as a course's does. */}
      <h1 dir="auto" className={cn("max-w-full self-stretch wrap-anywhere", [...title].length > 70 ? "text-h2" : "text-title")}>
        {title}
      </h1>
      <Facts facts={facts} />
      <p dir="auto" className="mt-2 max-w-[62ch] self-stretch text-read whitespace-pre-line wrap-anywhere">
        {instructions}
      </p>
      {action && <div className="mt-2 flex w-full min-w-0 flex-col items-start gap-3">{action}</div>}
    </div>
  );
}

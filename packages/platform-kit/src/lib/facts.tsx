import type { ReactNode } from "react";

export type Fact = [what: string, value: ReactNode];

/** What there is to know about something, in two columns. */
export function Facts({ facts }: { facts: Fact[] }) {
  if (!facts.length) return null;
  return (
    <dl className="mt-2 grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 self-stretch">
      {facts.map(([what, value]) => (
        <div key={what} className="contents">
          <dt className="font-semibold">{what}</dt>
          <dd className="min-w-0 text-muted-foreground wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

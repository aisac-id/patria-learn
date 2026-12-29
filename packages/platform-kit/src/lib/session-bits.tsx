import { buttonClasses } from "#lib/button-classes";
import Link from "#lib/link";

export type SessionNote = { label: string; text: string; href?: string };

/** What was written about a session, and by whom. */
export function SessionNotes({ notes }: { notes: SessionNote[] }) {
  return notes.map((note) => (
    <div key={note.label} className="min-w-0 text-muted-foreground">
      <p className="text-meta font-semibold">{note.label}</p>
      {note.href ? (
        <p className="wrap-anywhere">
          <Link href={note.href} className="rounded-sm underline underline-offset-[3px] hover:text-foreground">
            <bdi>{note.text}</bdi>
          </Link>
        </p>
      ) : (
        <p className="whitespace-pre-line wrap-anywhere">{note.text}</p>
      )}
    </div>
  ));
}

/** The call, and the file for a calendar. `which` tells the ones of several sessions apart for a screen reader. */
export function CallLinks({ callHref, calendarHref, which }: { callHref?: string; calendarHref?: string; which: string }) {
  if (!callHref && !calendarHref) return null;
  return (
    <div className="mt-1 flex min-w-0 flex-wrap gap-2">
      {callHref && (
        // The call is on another site, which isn't told where its visitor came from.
        <a href={callHref} target="_blank" rel="noopener noreferrer" className={buttonClasses({ size: "sm" })}>
          <span>
            Open the call<span className="sr-only">{` with ${which}`}</span>
          </span>
        </a>
      )}
      {calendarHref && (
        <a href={calendarHref} download className={buttonClasses({ variant: "ghost", size: "sm" })}>
          <span>
            Add to calendar<span className="sr-only">{`: ${which}`}</span>
          </span>
        </a>
      )}
    </div>
  );
}

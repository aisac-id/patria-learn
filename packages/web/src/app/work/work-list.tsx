import { ButtonLink } from "@patria/platform-kit/parts/button";
import { WorkRows } from "@patria/platform-kit/parts/work-rows";
import { askAboutWorkPath } from "@/address";
import type { Work } from "@/server/work";
import { GiveFeedback, HandInAgain, TakeBack } from "./member-parts";
import { rowOf, type Side } from "./words";

type Props = { label: string; work: Work[]; side: Side; /** Who looks. */ memberId: string; headingLevel?: 2 | 3 };

/** Handed-in work with what its student or its mentor may do with each. */
export function WorkList({ label, work, side, memberId, headingLevel }: Props) {
  const now = new Date();
  return (
    <WorkRows
      label={label}
      headingLevel={headingLevel}
      rows={work.map((one) => ({
        ...rowOf(one, now, side),
        actions:
          side === "mentor" ? (
            one.answers && <GiveFeedback memberId={memberId} work={{ id: one.id, revision: one.revision, title: one.assignment.title }} student={one.student.name} before={one.state === "submitted" ? undefined : { state: one.state, feedback: one.feedback! }} />
          ) : (
            <>
              {one.course.published && one.answers && <HandInAgain memberId={memberId} assignment={one.assignment} author={one.course.author} before={{ link: one.link, notes: one.notes, revision: one.revision }} />}
              {one.open && (
                <ButtonLink size="sm" href={askAboutWorkPath(one.course.authorId!, one.assignment.id)}>
                  Book a session about it
                </ButtonLink>
              )}
              <TakeBack assignment={one.assignment} answered={one.feedback !== null} />
            </>
          ),
      }))}
    />
  );
}

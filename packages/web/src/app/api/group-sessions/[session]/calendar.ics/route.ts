import { idFrom } from "../../../../../address";
import { groupCalendarFile } from "../../../../../calendar-file";
import { refuse } from "../../../../../server/api";
import { calendarAnswer } from "../../../../../server/calendar-answer";
import { groupSession } from "../../../../../server/group-sessions";
import { currentMember } from "../../../../../server/member";
import { settings } from "../../../../../server/settings";
import { whatWentWrong } from "../../../../../server/what-went-wrong";

type Props = { params: Promise<{ session: string }> };

/** A session that is ahead, for the calendar of its mentor or of who has a seat. Anyone else gets the same 404 as for a session that isn't there. */
export async function GET(_: Request, { params }: Props) {
  try {
    const id = idFrom((await params).session);
    const member = await currentMember();
    const session = member && id && (await groupSession(id, member));
    // Whoever may have the link has it, and only while it is ahead.
    if (!session || !session.link) return refuse("gone");
    return calendarAnswer(groupCalendarFile({ ...session, mentor: session.mentor.name }, new URL(settings().SITE_ADDRESS).hostname), `group-session-${session.id}`);
  } catch (error) {
    console.error("The calendar file of a group session failed:", whatWentWrong(error));
    return refuse("failed");
  }
}

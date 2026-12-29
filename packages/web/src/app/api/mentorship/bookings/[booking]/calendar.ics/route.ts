import { idFrom } from "../../../../../../address";
import { calendarFile } from "../../../../../../calendar-file";
import { refuse } from "../../../../../../server/api";
import { sessionForCalendar } from "../../../../../../server/bookings";
import { currentMember } from "../../../../../../server/member";
import { settings } from "../../../../../../server/settings";
import { whatWentWrong } from "../../../../../../server/what-went-wrong";

type Props = { params: Promise<{ booking: string }> };

/** A confirmed session for a calendar. Anyone but its two people gets the same 404 as for a session that isn't there. */
export async function GET(_: Request, { params }: Props) {
  try {
    const id = idFrom((await params).booking);
    const member = await currentMember();
    const session = member && id && (await sessionForCalendar(member, id));
    if (!session) return refuse("gone");
    return new Response(calendarFile(session, new URL(settings().SITE_ADDRESS).hostname), {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="session-${session.id}.ics"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("The calendar file of a session failed:", whatWentWrong(error));
    return refuse("failed");
  }
}

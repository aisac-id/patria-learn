import { ButtonLink } from "@patria/platform-kit/parts/button";
import { Page } from "@patria/platform-kit/parts/page";
import { QuickFilter } from "@patria/platform-kit/parts/quick-filter";
import { StateMessage } from "@patria/platform-kit/parts/state-message";
import type { Metadata } from "next";
import { myHours } from "@/server/availability";
import { waitingRequests } from "@/server/booking-states";
import { mentorOrRefused } from "@/server/member";
import { zoneChoices } from "@/time-zone";
import { mentorPages } from "../pages";
import { HoursForm } from "./hours-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My hours" };

export default async function MyHoursPage() {
  const member = await mentorOrRefused("/my-mentorship/availability");
  const now = new Date();
  const [mine, waiting] = await Promise.all([myHours(member, now), waitingRequests(member, now)]);
  return (
    <Page name="my-hours" width="narrow" gap="md">
      <QuickFilter label="Mentor pages" choices={mentorPages("hours", waiting)} />
      {mine ? (
        <HoursForm
          memberId={member.id}
          hours={mine.hours}
          revision={mine.revision}
          open={mine.open}
          suspended={mine.suspended}
          now={now.getTime()}
          // Found by the continent too, and by the city as the time zone database writes it.
          zones={zoneChoices(mine.hours.timeZone).map((zone) => ({ ...zone, also: zone.value }))}
        />
      ) : (
        <StateMessage
          kind="empty"
          headingLevel={1}
          title="First make your mentor page"
          description="Students read it before they ask for a session. After that you say here when you have time."
          action={
            <ButtonLink href="/my-mentorship/profile" variant="primary">
              Make my mentor page
            </ButtonLink>
          }
        />
      )}
    </Page>
  );
}

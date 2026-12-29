import { ButtonLink } from "@patria/platform-kit/parts/button";
import { Page } from "@patria/platform-kit/parts/page";
import { QuickFilter } from "@patria/platform-kit/parts/quick-filter";
import { StateMessage } from "@patria/platform-kit/parts/state-message";
import type { Metadata } from "next";
import { waitingRequests } from "@/server/booking-states";
import { mentorOrRefused } from "@/server/member";
import { mySessionTypes } from "@/server/session-types";
import { mentorPages } from "../pages";
import { TypesForm } from "./types-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "What I offer" };

export default async function MySessionTypesPage() {
  const member = await mentorOrRefused("/my-mentorship/session-types");
  const [mine, waiting] = await Promise.all([mySessionTypes(member), waitingRequests(member)]);
  return (
    <Page name="my-session-types" width="narrow" gap="md">
      <QuickFilter label="Mentor pages" choices={mentorPages("offer", waiting)} />
      {mine ? (
        <TypesForm memberId={member.id} types={mine.types} revision={mine.revision} />
      ) : (
        <StateMessage
          kind="empty"
          headingLevel={1}
          title="First make your mentor page"
          description="Students read it before they ask for a session. After that you say here what they can ask you for."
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

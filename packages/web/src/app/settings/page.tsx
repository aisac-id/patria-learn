import { Page } from "@patria/platform-kit/parts/page";
import type { Metadata } from "next";
import { countedOn, mySettings } from "@/server/account";
import { wasAsked } from "@/server/booking-states";
import { sendsMail } from "@/server/mail";
import { memberOrSignIn } from "@/server/member";
import { isMentor } from "@/server/permissions";
import { listTopics } from "@/server/topics";
import { hasCourses } from "@/server/writing";
import { zoneChoices } from "@/time-zone";
import { DeleteAccount } from "./delete-account";
import { SettingsForm } from "./settings-form";
import { toFields } from "./words";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Settings", robots: { index: false, follow: false } };

export default async function SettingsPage() {
  const member = await memberOrSignIn("/settings");
  const [settings, shown, ahead, asked, writes] = await Promise.all([mySettings(member), listTopics(), countedOn(member), wasAsked(member), hasCourses(member)]);
  return (
    <Page name="settings" width="narrow">
      <SettingsForm
        memberId={member.id}
        settings={toFields(settings)}
        revision={settings.revision}
        zones={zoneChoices(settings.timeZone || undefined)}
        // Also the ones of theirs that an admin hid since.
        topics={[...shown, ...settings.topics.filter(({ id }) => !shown.some((topic) => topic.id === id))]}
        mentor={isMentor(member)}
        mails={sendsMail()}
      />
      <DeleteAccount
        writes={writes}
        ahead={ahead}
        cancelAt={[
          ...(ahead.sessions ? [{ label: "My sessions", href: "/my-sessions" }] : []),
          ...(ahead.sessions && asked ? [{ label: "My mentorship", href: "/my-mentorship" }] : []),
          ...(ahead.group ? [{ label: "Group sessions", href: "/my-mentorship/group-sessions" }] : []),
        ]}
      />
    </Page>
  );
}

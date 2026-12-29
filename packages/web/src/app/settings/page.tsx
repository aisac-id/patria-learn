import { Page } from "@patria/platform-kit/parts/page";
import type { Metadata } from "next";
import { mySettings } from "@/server/account";
import { sendsMail } from "@/server/mail";
import { memberOrSignIn } from "@/server/member";
import { isMentor } from "@/server/permissions";
import { listTopics } from "@/server/topics";
import { zoneChoices } from "@/time-zone";
import { SettingsForm } from "./settings-form";
import { toFields } from "./words";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Settings", robots: { index: false, follow: false } };

export default async function SettingsPage() {
  const member = await memberOrSignIn("/settings");
  const [settings, shown] = await Promise.all([mySettings(member), listTopics()]);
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
    </Page>
  );
}

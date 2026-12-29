import { Page } from "@patria/platform-kit/parts/page";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { onboardingPath, safeNext } from "@/address";
import { memberOrSignIn } from "@/server/member";
import { isNewHere } from "@/server/onboarding";
import { listTopics } from "@/server/topics";
import { zoneChoices } from "@/time-zone";
import { OnboardingForm } from "./onboarding-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Welcome", robots: { index: false, follow: false } };

/** Every sign-in passes here. Whoever answered or skipped it before goes on at once. */
export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const to = safeNext((await searchParams).next);
  const member = await memberOrSignIn(onboardingPath(to));
  if (!(await isNewHere(member))) redirect(to);
  return (
    <Page name="onboarding" width="narrow">
      <PageHeader title={`Welcome, ${member.name}`} description="A few questions, so the site fits you. You can skip them, and you won't be asked again." />
      <OnboardingForm to={to} zones={zoneChoices()} topics={await listTopics()} />
    </Page>
  );
}

import { AnswerLine, Answers } from "@patria/platform-kit/parts/answer-line";
import { ButtonLink } from "@patria/platform-kit/parts/button";
import { Page } from "@patria/platform-kit/parts/page";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import { QuickFilter } from "@patria/platform-kit/parts/quick-filter";
import { ReviewRows } from "@patria/platform-kit/parts/review-rows";
import { SearchBox } from "@patria/platform-kit/parts/search-box";
import { StateMessage } from "@patria/platform-kit/parts/state-message";
import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { mentorPath } from "@/address";
import { ago } from "@/ago";
import { adminReviews, howManyWait, perAdminPage } from "@/server/admin";
import { cleanSearch } from "@/server/courses";
import { memberOrSignIn } from "@/server/member";
import { More } from "../../more";
import { adminPages, reviewsPath } from "../address";
import { HideButton } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Reviews, for admins", robots: { index: false, follow: false } };

type Asked = string | string[] | undefined;
type Props = { searchParams: Promise<{ q?: Asked; more?: Asked }> };

const first = (value: Asked) => [value].flat()[0];

// No loading.tsx and no <Suspense> above this page: with one, a refusal would be answered with status 200.
export default async function ReviewsPage({ searchParams }: Props) {
  const member = await memberOrSignIn("/admin/reviews");
  if (!member.isAdmin) forbidden();
  const asked = await searchParams;
  const q = cleanSearch(first(asked.q) ?? "");
  const [{ reviews, found, steps }, waiting] = await Promise.all([adminReviews(member, { search: q, steps: Number(first(asked.more)) }), howManyWait(member)]);
  const now = new Date();
  return (
    <Page name="admin-reviews" width="medium" gap="md">
      <Answers>
        <QuickFilter label="Admin pages" choices={adminPages("reviews", waiting)} />
        <PageHeader title="Reviews" description="What students say about their sessions. Everyone reads it on the mentor's page. Hide what insults someone, tells something private or advertises, and not what is only critical." />
        <AnswerLine />
        <SearchBox action="/admin/reviews" label="Search reviews by a name or their words" defaultValue={q || undefined} />
        {reviews.length > 0 ? (
          <ReviewRows
            label="Reviews"
            headingLevel={2}
            rows={reviews.map(({ id, name, mentor, shown, comment, tags, at, hiddenAt }) => ({
              id,
              name,
              about: { name: mentor.name, href: shown ? mentorPath(mentor.id) : undefined },
              when: ago(at, now),
              tags,
              text: comment,
              hidden: hiddenAt !== null,
              actions: <HideButton id={id} name={name} hidden={hiddenAt !== null} />,
            }))}
          />
        ) : q ? (
          <StateMessage kind="empty" headingLevel={2} title={`No review matches “${q}”`} description="Try a shorter or a different word." action={<ButtonLink href="/admin/reviews">Clear search</ButtonLink>} />
        ) : (
          <StateMessage kind="empty" headingLevel={2} title="No reviews yet" description="When a student writes about a session that took place, it shows here." />
        )}
        <More perStep={perAdminPage} shown={reviews.length} found={found} href={reviewsPath({ q, more: steps + 1 })} />
      </Answers>
    </Page>
  );
}

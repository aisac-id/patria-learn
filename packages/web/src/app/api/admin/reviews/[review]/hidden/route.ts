import { idFrom } from "../../../../../../address";
import { hideReview } from "../../../../../../server/admin";
import { answer } from "../../../../../../server/api";
import { adminOnly } from "../../../../../../server/permissions";

type Props = { params: Promise<{ review: string }> };

const hide = (hidden: boolean) => (request: Request, { params }: Props) =>
  answer(request, async (admin) => {
    adminOnly(admin);
    const review = idFrom((await params).review);
    return review !== undefined && (await hideReview(admin, review, hidden)) ? { ok: true } : { ok: false, why: "gone" };
  });

/** Takes what a student said about a session off the mentor's page. */
export const PUT = hide(true);
/** Puts it back. */
export const DELETE = hide(false);

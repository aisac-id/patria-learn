import { authorFrom } from "../../../../../../address";
import { suspendPage } from "../../../../../../server/admin";
import { answer } from "../../../../../../server/api";
import { adminOnly } from "../../../../../../server/permissions";

type Props = { params: Promise<{ member: string }> };

const suspend = (suspended: boolean) => (request: Request, { params }: Props) =>
  answer(request, async (admin) => {
    adminOnly(admin);
    const member = authorFrom((await params).member);
    return member !== undefined && (await suspendPage(admin, member, suspended)) ? { ok: true } : { ok: false, why: "gone" };
  });

/** Suspends a mentor's page: only they can still see it. */
export const PUT = suspend(true);
/** Shows it to everyone again. */
export const DELETE = suspend(false);

import { authorFrom } from "../../../../../../address";
import { endPause } from "../../../../../../server/admin";
import { answer } from "../../../../../../server/api";
import { adminOnly } from "../../../../../../server/permissions";

type Props = { params: Promise<{ member: string }> };

/** Lets a member ask for sessions again who missed too many. */
export const DELETE = (request: Request, { params }: Props) =>
  answer(request, async (admin) => {
    adminOnly(admin);
    const member = authorFrom((await params).member);
    return member !== undefined && (await endPause(admin, member)) ? { ok: true } : { ok: false, why: "gone" };
  });

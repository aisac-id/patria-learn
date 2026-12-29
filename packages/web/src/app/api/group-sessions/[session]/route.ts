import { idFrom } from "../../../../address";
import { answer } from "../../../../server/api";
import { changeGroupSession } from "../../../../server/group-sessions";

type Props = { params: Promise<{ session: string }> };

/** Its mentor changes what it is about, when it is or how many seats it has, before it starts. */
export const PUT = (request: Request, { params }: Props) =>
  answer(request, async (member, input) => {
    const session = idFrom((await params).session);
    return session === undefined ? { ok: false, why: "gone" } : changeGroupSession(member, session, input);
  });

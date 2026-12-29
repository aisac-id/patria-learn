import { idFrom } from "../../../../../address";
import { answer } from "../../../../../server/api";
import { endGroupSession } from "../../../../../server/group-sessions";

type Props = { params: Promise<{ session: string }> };

/** Its mentor calls it off, `{ to: "cancelled", reason }`, or says that it took place, `{ to: "completed" }`. */
export const PUT = (request: Request, { params }: Props) =>
  answer(request, async (member, input) => {
    const session = idFrom((await params).session);
    return session === undefined ? { ok: false, why: "gone" } : endGroupSession(member, session, input);
  });

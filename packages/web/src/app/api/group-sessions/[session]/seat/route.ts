import { idFrom } from "../../../../../address";
import { answer } from "../../../../../server/api";
import { giveUpSeat, takeSeat } from "../../../../../server/group-sessions";

type Props = { params: Promise<{ session: string }> };

/** A member takes a seat, or gives it up. */
export const PUT = (request: Request, { params }: Props) =>
  answer(request, async (member) => {
    const session = idFrom((await params).session);
    return session === undefined ? { ok: false, why: "gone" } : takeSeat(member, session);
  });
export const DELETE = (request: Request, { params }: Props) =>
  answer(request, async (member) => {
    const session = idFrom((await params).session);
    return session === undefined ? { ok: false, why: "gone" } : giveUpSeat(member, session);
  });

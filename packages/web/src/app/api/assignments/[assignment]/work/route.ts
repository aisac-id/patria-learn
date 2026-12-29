import { idFrom } from "../../../../../address";
import { answer } from "../../../../../server/api";
import { handIn, takeBackWork } from "../../../../../server/work";

type Props = { params: Promise<{ assignment: string }> };

/** A student hands in work, or something else instead of it. */
export const PUT = (request: Request, { params }: Props) =>
  answer(request, async (member, input) => {
    const id = idFrom((await params).assignment);
    return id === undefined ? { ok: false, why: "gone" } : handIn(member, id, input);
  });
/** They take it back. */
export const DELETE = (request: Request, { params }: Props) =>
  answer(request, async (member) => {
    const id = idFrom((await params).assignment);
    return id === undefined ? { ok: false, why: "gone" } : takeBackWork(member, id);
  });

import { idFrom } from "../../../../address";
import { answer } from "../../../../server/api";
import { changeAssignment, deleteAssignment } from "../../../../server/assignments";

type Props = { params: Promise<{ assignment: string }> };

/** Its author changes it. */
export const PUT = (request: Request, { params }: Props) =>
  answer(request, async (member, input) => {
    const id = idFrom((await params).assignment);
    return id === undefined ? { ok: false, why: "gone" } : changeAssignment(member, id, input);
  });
/** Its author deletes it. */
export const DELETE = (request: Request, { params }: Props) =>
  answer(request, async (member) => {
    const id = idFrom((await params).assignment);
    return id === undefined ? { ok: false, why: "gone" } : deleteAssignment(member, id);
  });

import { idFrom } from "../../../../address";
import { answer } from "../../../../server/api";
import { reviewWork } from "../../../../server/work";

/** The author of the course says what they think of handed-in work. */
export const PUT = (request: Request, { params }: { params: Promise<{ work: string }> }) =>
  answer(request, async (member, input) => {
    const id = idFrom((await params).work);
    return id === undefined ? { ok: false, why: "gone" } : reviewWork(member, id, input);
  });

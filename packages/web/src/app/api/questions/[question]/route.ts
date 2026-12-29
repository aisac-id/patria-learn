import { idFrom } from "../../../../address";
import { answer } from "../../../../server/api";
import { withdrawQuestion } from "../../../../server/questions";

type Props = { params: Promise<{ question: string }> };

/** Takes back a question of one's own that isn't answered yet. */
export const DELETE = (request: Request, { params }: Props) =>
  answer(request, async (member) => {
    const question = idFrom((await params).question);
    return question === undefined ? { ok: false, why: "gone" } : withdrawQuestion(member, question);
  });

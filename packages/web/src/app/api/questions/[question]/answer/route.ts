import { idFrom } from "../../../../../address";
import { answer } from "../../../../../server/api";
import { answerQuestion } from "../../../../../server/questions";

type Props = { params: Promise<{ question: string }> };

/** The answer of the course's author, or a better one: `{ answer }`. */
export const PUT = (request: Request, { params }: Props) =>
  answer(request, async (member, input) => {
    const question = idFrom((await params).question);
    return question === undefined ? { ok: false, why: "gone" } : answerQuestion(member, question, input);
  });

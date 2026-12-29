import { idFrom } from "../../../../../address";
import { answer } from "../../../../../server/api";
import { hideQuestion } from "../../../../../server/questions";

type Props = { params: Promise<{ question: string }> };

const hide = (hidden: boolean) => (request: Request, { params }: Props) =>
  answer(request, async (member) => {
    const question = idFrom((await params).question);
    return question === undefined ? { ok: false, why: "gone" } : hideQuestion(member, question, hidden);
  });

/** Takes a question and its answer away from readers. For the course's author, and for admins. */
export const PUT = hide(true);
/** Shows them again. */
export const DELETE = hide(false);

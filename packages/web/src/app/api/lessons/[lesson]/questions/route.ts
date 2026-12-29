import { idFrom } from "../../../../../address";
import { answer } from "../../../../../server/api";
import { askQuestion } from "../../../../../server/questions";

type Props = { params: Promise<{ lesson: string }> };

/** Asks the author something about a lesson that readers see: `{ text }`. */
export const POST = (request: Request, { params }: Props) =>
  answer(request, async (member, input) => {
    const lesson = idFrom((await params).lesson);
    return lesson === undefined ? { ok: false, why: "gone" } : askQuestion(member, lesson, input);
  });

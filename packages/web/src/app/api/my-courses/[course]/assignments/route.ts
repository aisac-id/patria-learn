import { idFrom } from "../../../../../address";
import { answer } from "../../../../../server/api";
import { addAssignment } from "../../../../../server/assignments";

type Props = { params: Promise<{ course: string }> };

/** Adds an assignment to a course of theirs. The answer has its number. */
export const POST = (request: Request, { params }: Props) =>
  answer(request, async (member, input) => {
    const course = idFrom((await params).course);
    return course === undefined ? { ok: false, why: "gone" } : addAssignment(member, course, input);
  });

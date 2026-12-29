import { idFrom } from "../../../../../../address";
import { answer } from "../../../../../../server/api";
import { writeReview } from "../../../../../../server/reviews";

type Props = { params: Promise<{ booking: string }> };

/** What the student of a completed session says about it, for everyone: `{ comment, tags }`. */
export const POST = (request: Request, { params }: Props) =>
  answer(request, async (member, input) => {
    const booking = idFrom((await params).booking);
    return booking === undefined ? { ok: false, why: "gone" } : writeReview(member, booking, input);
  });

import { answer } from "../../../server/api";
import { onboard } from "../../../server/onboarding";

/** What a new member answers: `{ timeZone, topics }`. Each may be missing, and `{}` skips it. */
export const POST = (request: Request) => answer(request, onboard);

import { answer } from "../../../server/api";
import { planGroupSession } from "../../../server/group-sessions";

/** A mentor plans a session for many. The answer has its number. */
export const POST = (request: Request) => answer(request, (member, input) => planGroupSession(member, input));

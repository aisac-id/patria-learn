import { answer } from "../../../../server/api";
import { saveSessionTypes } from "../../../../server/session-types";

/** Saves what the mentor who asks offers, all of it at once. */
export const PUT = (request: Request) => answer(request, saveSessionTypes);

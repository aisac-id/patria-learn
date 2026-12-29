import { deleteAccount } from "../../../server/account";
import { answer } from "../../../server/api";

/** Deletes the member who asks, with everything of theirs. The body holds the word they typed. */
export const DELETE = (request: Request) => answer(request, deleteAccount);

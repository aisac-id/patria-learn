import { answer } from "../../../../../server/api";
import { hideSetup } from "../../../../../server/mentor-setup";

/** Puts away the list of what a new mentor has to do. */
export const POST = (request: Request) => answer(request, hideSetup);

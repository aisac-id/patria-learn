import { unstable_rethrow } from "next/navigation";
import { currentMember } from "@/server/member";
import { whatWentWrong } from "@/server/what-went-wrong";

/** Who looks at a page that everyone can read. When that can't be told it is shown as to a visitor. */
export async function readerOrVisitor(page: string) {
  try {
    return await currentMember();
  } catch (error) {
    unstable_rethrow(error);
    console.error(`${page} couldn't tell who reads it:`, whatWentWrong(error));
    return undefined;
  }
}

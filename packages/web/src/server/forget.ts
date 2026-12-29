/**
 * Deleting a member with everything of theirs. `ops forget-member` does it for who asks, and `/settings` for oneself.
 *
 * The rows go first, in one transaction, and the files after them. Which files are still to go is written down in that
 * same transaction, so running it again after a crash finishes it, also when the member's row is already gone. The
 * note is a row of `verifications`: the one table for short-lived things, which backups leave empty.
 */
import { eq, like } from "drizzle-orm";
import { db } from "./db";
import { courses, images, members, verifications } from "./db/schema";
import { deleteFiles } from "./image-cleanup";

const start = "forget-member:";
const noteOf = (email: string) => `${start}${email.toLowerCase()}`;

/** How many files of a member who is gone may still be there. Undefined when there is no note about any. */
export async function filesToGo(email: string) {
  const notes = await db().select({ value: verifications.value }).from(verifications).where(eq(verifications.identifier, noteOf(email)));
  return notes.length ? notes.reduce((sum, note) => sum + (JSON.parse(note.value) as string[]).length, 0) : undefined;
}

/** Deletes the files of rows that are gone, and then the note about them. Without an address: of everyone. Gives how many couldn't be deleted: their note stays, for the next time. */
export async function finishFiles(email?: string) {
  const notes = await db().select().from(verifications).where(email === undefined ? like(verifications.identifier, `${start}%`) : eq(verifications.identifier, noteOf(email)));
  let left = 0;
  for (const note of notes) {
    const stayed = await deleteFiles(JSON.parse(note.value) as string[]);
    left += stayed;
    if (!stayed) await db().delete(verifications).where(eq(verifications.id, note.id));
  }
  return left;
}

/** Deletes the rows, and gives the address that `finishFiles` needs after that. Undefined when the member is gone already. */
export async function forget(memberId: string) {
  return db().transaction(async (tx) => {
    // Holds off an upload or a new course of this member until the member is gone, and then it is refused.
    const [member] = await tx.select({ email: members.email }).from(members).where(eq(members.id, memberId)).for("update");
    if (!member) return undefined;
    // Chapters and lessons go with their course. Sign-ins, accounts, applications, their page, their sessions with the
    // reviews of them, their group sessions and seats, and what they asked, set, picked, saved, finished and noted go with
    // the member, and an application that they answered as an admin stays, without their name.
    await tx.delete(courses).where(eq(courses.authorId, memberId));
    const gone = await tx.delete(images).where(eq(images.memberId, memberId)).returning({ id: images.id });
    if (gone.length) await tx.insert(verifications).values({ id: `forget:${memberId}`, identifier: noteOf(member.email), value: JSON.stringify(gone.map((one) => one.id)), expiresAt: new Date("9999-01-01") });
    await tx.delete(members).where(eq(members.id, memberId));
    return member.email;
  });
}

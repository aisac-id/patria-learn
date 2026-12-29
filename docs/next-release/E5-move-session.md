# E5. Moving a session

- **New:** a student or a mentor moves a session to another free time of the mentor, with "Move" on their list. What it is about, its course and its length stay.
- **Rules:** the old time is free at once. Whoever didn't pick the new time says yes to it, so a confirmed session waits again. A session can be moved 3 times.
- **New:** the account menu says how many of a student's sessions wait for their yes, and each list says who moved a session, and when it was before.
- **Changed:** with a mail server, the other person gets a mail about the new time, and another one when they agreed on it. `/privacy` tells about both.
- **Calendar:** the file of a moved session changes the entry that is there, and adds none.
- **Database:** adds the columns `moved_by`, `moved_from` and `moves` to `mentorship_bookings`. Nothing is removed.
- **For builders:** `moveBooking` in `server/booking-moves.ts` moves it, under the locks of a new booking. `canBecome` in `booking-state.ts` now asks who wants to, and who picked the time.

# B5. The sessions of a student and of a mentor

- **New:** `/my-sessions` lists what a member asked for: ahead, and past or called off. They can cancel, and say why.
- **New:** `/my-mentorship` lists what students asked a mentor for. The mentor confirms with the link to the call and a note, declines, cancels, or marks a session as completed. It also leads to their page and their hours. Someone who isn't a mentor any more keeps the page while they have sessions.
- **New:** the account menu leads to both, and says how many requests wait for a mentor's answer.
- **Changed:** in the account menu "My mentorship" stands where "My mentor page" was.
- **Rules:** declining and cancelling free the time at once. A suspended mentor, and one without the role, can't confirm. A request that nobody answered before it starts says "Not answered". For everyone but its two people a session answers 404, also for an admin.
- **For builders:** `changeBooking` in `server/booking-states.ts` makes every change. It carries the revision the page showed, so an old page never overwrites a newer state. `booking-state.ts` says which state leads to which, for the server and the buttons.

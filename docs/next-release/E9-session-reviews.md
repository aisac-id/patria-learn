# E9. Reviews of sessions

- **New:** after a completed session its student can write one review on `/my-sessions`: with a click on what was good, in their own words, or both. It stands on the mentor's page, with the student's name.
- **New:** a mentor's page says how many sessions they completed.
- **New for admins:** `/admin/reviews` lists every review. A button hides one, or shows it again.
- **Rules:** a review can't be changed afterwards, and there are no stars. [Decision 19](../decisions/019-mentorship-booking.md) says why.
- **Changed:** `/privacy` tells about it. `ops forget-member` deletes the reviews someone wrote, and those about them.
- **Limits:** 1,000 letters.
- **Database:** adds the table `mentorship_reviews`. Nothing is removed.

# E16. Saving a mentor

- **New:** "Save mentor" on a mentor's page, for members. `/my-learning` lists the saved ones, who is open first, and leads to their free times.
- **New:** with a mail server in the settings, "Tell me when there are free times" on the page of a mentor who has none now. One mail comes once there are, and at most one in 7 days about the same mentor.
- **Changed:** `ops send-reminders`, which the timer runs every 10 minutes, also sends these. The timer itself is the same.
- **Changed:** `/privacy` tells about it, and `ops forget-member` lists the saved mentors and deletes them with the member.
- **Database:** adds the table `saved_mentors`. Nothing is removed.

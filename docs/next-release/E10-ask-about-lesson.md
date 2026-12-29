# E10. Ask the author about a lesson

- **New:** under a lesson, "Stuck on this lesson?" leads to its author's page, when they are a mentor who is open for sessions. The request there is about that lesson.
- **New:** both people see the lesson's name with the session, with a link to it. The course's name is a link too.
- **For other programs:** `/api/mentorship/bookings` takes a `lesson` next to `course`.
- **Database:** adds the column `lesson_id` to `mentorship_bookings`. Nothing is removed.

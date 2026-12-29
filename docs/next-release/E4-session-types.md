# E4. What a mentor offers

- **New:** on "What I offer", next to their page and their hours, a mentor lists what students can ask them for: a name, a length of 15 to 60 minutes, what they do in it, and what a student should write or bring. They can move them, change them, delete them, and take one off the list for a while.
- **New:** on a mentor's page a student picks one of them first, and then a time that is as long. What to write or bring stands above the form. For a mentor who offers nothing in particular, all is as before.
- **New:** the name shows with the session in every list, and in the calendar file. It stays when the mentor takes it off the list, and goes when they delete it.
- **New:** `GET /api/mentors/<id>/slots?type=` gives the free times for one of them.
- **Changed:** `/privacy` and `ops forget-member` tell about it.
- **Database:** adds the table `mentor_session_types`, and the column `session_type_id` in `mentorship_bookings`. Nothing is removed.
- **For builders:** `server/session-types.ts` saves them all at once, under the revision of the mentor's page. `mentorStarts` in `server/availability.ts` works out the free times for several lengths from one read. `SessionTypeEditor` is a new part of the kit, and `SessionRows` takes a `kind`.

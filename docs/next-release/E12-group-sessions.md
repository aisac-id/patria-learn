# E12. Group sessions

- **New:** `/sessions` lists the sessions that mentors give for many, by topic, and works without the page's script. Everyone can read about them, and a member takes a seat with one press. Who has a seat gets the link to the call and a file for their calendar, and finds the session under "My sessions".
- **New for mentors:** `/my-mentorship/group-sessions` to plan one, change it, call it off and see who has a seat, by name.
- **New:** a mentor's page and a course's page show the next group sessions of that mentor or about that course.
- **Seats:** there are never more people than seats, also when many want the last one at the same moment. [Decision 21](../decisions/021-group-sessions.md) has the rules and limits.
- **Changed:** a mentor's free times leave out the time of their group sessions.
- **Changed:** `/privacy` tells about it. `ops forget-member` deletes a member's group sessions and seats. The sitemap names the ones that are ahead.
- **Not there yet:** nobody gets a mail about a group session.
- **Database:** adds the tables `group_sessions` and `group_session_rsvps`. Nothing is removed.

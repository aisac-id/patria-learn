# E19. Handing in work

- **New:** on the page of an assignment, a member hands in a link to what they built, with a few words. `/my-learning/work` lists it all, with the feedback on it.
- **New for mentors:** `/my-mentorship/work` lists what students handed in, who waits longest on top. You say whether it is done or not yet, and what to do next. How many wait stands beside "My mentorship".
- **New:** "Book a session about it" leads from the work to the mentor's page, with the link and the course filled in, while the mentor is open.
- **Who sees it:** only the student and the author of the course. [Decision 22](../decisions/022-assignments.md) has the rules.
- **Changed:** deleting an assignment or a course also deletes what students handed in for it, and the question before it says so.
- **Changed:** `/privacy` tells about it, and `ops forget-member` counts and deletes a member's work.
- **Database:** adds the table `assignment_submissions`. Nothing is removed.

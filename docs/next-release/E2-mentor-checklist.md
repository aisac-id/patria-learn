# E2. What a new mentor does first

- **New:** `/my-mentorship` shows a new mentor what is left before a student can book them: their page with a topic, their hours, and opening for sessions. Writing a course is on the list too, and doesn't count. Each step leads to where it is done.
- **New:** the list goes by itself once all of it is done. A mentor who only wants to write can hide it for good.
- **New:** `/my-courses` says so to a mentor who has no page yet, until they hide the list.
- **New:** `/my-mentorship` links to the mentor's page as everyone sees it.
- **For builders:** `mentorSetup` in `server/mentor-setup.ts` works the steps out from the database each time. `SetupChecklist` is a new part of the kit. The column `setup_hidden_at` is on `members`, because someone who hides the list may never make a page.

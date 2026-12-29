# B2. Suspending a mentor's page

- **New:** on `/admin/mentors` an admin suspends a mentor's page and shows it again. Until then nobody else can open it, and it isn't in the list of mentors or the sitemap. The mentor reads on their own page that an admin suspended it, and can still change it. Their role and their courses stay.
- **Changed:** on `/admin/mentors` the name of a mentor leads to their page when it is shown.
- **For builders:** `suspendPage` in `server/admin.ts`, and `page` in what `adminMembers` returns.

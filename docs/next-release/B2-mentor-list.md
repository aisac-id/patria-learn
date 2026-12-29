# B2. The list of mentors

- **New:** `/mentors` lists the mentors who made a page. It can be searched, and narrowed to one topic or to who is open for sessions. Everyone reads it, also without an account.
- **New:** the header and the footer lead there. On a phone the header has no links, so there it is the footer.
- **Changed:** on a mentor's page the topics lead to the list, and so does the link on top.
- **Changed:** a member whose header has four links or more sees them from 1152 pixels wide. Below that, those pages are in their menu, as they were on narrower screens.
- **New:** the sitemap lists `/mentors` and each mentor's page. A release opens `/mentors` before it is called done.
- **For builders:** `listMentors` and `countMentors` in `server/mentors.ts`. They search with the words of the catalog's search.

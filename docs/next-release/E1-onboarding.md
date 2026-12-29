# E1. The first visit of a member

- **New:** `/onboarding`. The first time someone signs in, they are asked for their time zone, whether they want to learn or to teach, and for up to five topics to learn about. The browser fills in the zone. They can skip all of it, and are asked only once.
- **New:** someone who wants to teach goes on to `/become-a-mentor`. Everyone else goes on to where they were going.
- **New:** a mail about a session gives a student the time in their own zone, when they gave one.
- **Rules:** whoever signed in before this version isn't asked. Reading still needs no account, and a member who leaves the page can use the whole site. Only the member sees what they answered.
- **Changed:** every sign-in comes back through `/onboarding`, which sends a member who isn't new on at once.
- **Changed:** `/privacy` tells about it, and `forget-member` lists and deletes it.
- **For builders:** the table `member_interests`, and the columns `onboarded_at` and `time_zone` of `members`. `signInAsNew` in the page tests skips the questions.

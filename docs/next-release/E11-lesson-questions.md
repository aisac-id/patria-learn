# E11. Questions under a lesson

- **New:** a signed-in reader can ask the author of a lesson a question. The author answers once, and then everyone reads both under the lesson, with the reader's name. It works without the page's script.
- **New for mentors:** `/my-mentorship/questions` has all questions, those that wait on top. The number next to "My mentorship" counts them too.
- **New:** `/my-learning/questions` shows what someone asked, with the answers.
- **New for admins:** under a lesson they see what waits and what is hidden, and can hide a question. Its author can't show that one again.
- **Limits:** 1,000 letters for a question and 3,000 for an answer, 10 questions in a day, and 3 that wait in one course. [Decision 20](../decisions/020-questions-under-lessons.md) says why.
- **Changed:** `/privacy` tells about it. `ops forget-member` deletes what someone asked.
- **Database:** adds the table `lesson_questions`. Nothing is removed.

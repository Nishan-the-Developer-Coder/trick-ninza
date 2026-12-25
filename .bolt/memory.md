# Project memory

## Product intent & audience

- Mental-math practice web app ("math tricks"): teaches calculation tricks with worked examples and quizzes, covering addition, subtraction, and multiplication (3 subjects, 20 tricks, 40 quiz questions).
- Roadmap includes gamified progress features: streaks, scores, progress tracking.
- Audience inferred: learners/practicers of mental math; currently anonymous visitors (no auth).

## Brand personality & voice

- Educational and encouraging; friendly assistant-style tone. (Further voice details not yet established.)

## Visual design & UX direction

- No explicit design direction stated yet; current UI lives in a single static page with client-side script rendering tricks and quizzes.

## Decisions, constraints & rationale

- Added a Supabase database via migration:
  - Content tables (`subjects`, `tricks`, quiz questions) seeded from the hard-coded page content so content can be edited in one place later.
  - Practice-answers table records each quiz answer (choice, correctness, timestamp) as the foundation for streaks/scores/progress.
- Security model: content tables are publicly readable; practice-history table is insert-only (no update/delete) for visitors.
- The pages still load tricks/quizzes from the built-in hard-coded copy; the DB is not yet wired into the frontend (deliberate non-breaking step).
- Fixed a malformed package file that was blocking installs.

## Open questions & assumptions

- Assume anonymous users for now; whether practice tracking should later require auth/accounts is unresolved.
- Frontend-to-DB wiring (loading content and saving answers) is pending and the likely next step.
- Content management workflow (manual DB edits vs. future admin UI) not yet decided.
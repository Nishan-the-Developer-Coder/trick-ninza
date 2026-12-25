/*
# Add admin settings table and lock down write access

1. Plain-English summary
This migration prepares the database for the hidden admin area.
It adds a private table that remembers which account is the administrator,
and tightens permissions so that quiz content can no longer be changed by
the public — only by the admin backend, which acts with the server's
privileged key after verifying the admin's sign-in.

2. New Tables
- `admin_settings`
  - `user_id` (uuid, primary key): the administrator's auth account.
  - `email` (text, not null): the admin's current sign-in email.
  - `updated_at` (timestamp): when the credentials were last changed.
  - One row at most; the demo admin account itself is created by the admin
    server function on first use (never in a migration).

3. Modified Tables
- `subjects`, `tricks`, `quiz_questions`: public visitors keep read access
  (the app's content), but their earlier broad write grants are revoked.
  All future content writes happen through the admin backend using the
  service role.
- `practice_attempts`: reduced to insert-only for visitors, so logged
  answers cannot be read, edited, or deleted from the public side.
  (The earlier public SELECT policy is removed.)

4. Security changes
- RLS enabled on `admin_settings` with NO policies: it is fully invisible
  to the public; only the server's privileged key may touch it.
- Service role granted full access to every table (the admin backend's
  privileged key). Service role bypasses RLS but still needs grants.
- Public roles (anon + authenticated) are now read-only on content
  tables, and insert-only on practice_attempts.

5. Notes
- No transaction control statements are used.
- Idempotent: safe to re-run.
*/

CREATE TABLE IF NOT EXISTS admin_settings (
	user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
	email text NOT NULL,
	updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE admin_settings ENABLE ROW LEVEL SECURITY;

-- Public content tables: read-only for the public roles.
REVOKE ALL ON subjects, tricks, quiz_questions FROM anon, authenticated;
GRANT SELECT ON subjects, tricks, quiz_questions TO anon, authenticated;

-- Practice history: visitors may log answers only.
REVOKE ALL ON practice_attempts FROM anon, authenticated;
GRANT INSERT ON practice_attempts TO anon, authenticated;

DROP POLICY IF EXISTS "attempts_insert" ON practice_attempts;
DROP POLICY IF EXISTS "attempts_select" ON practice_attempts;

CREATE POLICY "attempts_insert" ON practice_attempts
FOR INSERT TO anon, authenticated WITH CHECK (true);

-- The admin backend uses the service role, which needs explicit grants.
GRANT ALL ON subjects, tricks, quiz_questions, practice_attempts, admin_settings TO service_role;

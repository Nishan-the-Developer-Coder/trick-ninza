# Trick-Ninza Security Specification

## 1. Data Invariants

1. **Public learning catalog**: `subjects`, `tricks`, `quiz_questions`, and `settings/site` are publicly readable. Only verified administrators (`nishansinghagomunda@gmail.com` with `email_verified == true`, or a UID registered in `/admins/{uid}`) may create, update, or delete them.
2. **Referential integrity**: Every `tricks/{id}` document must reference an existing `subjects/{subjectId}` (checked via `existsAfter`). Every `quiz_questions/{id}` document must reference an existing `tricks/{trickId}` (checked via `existsAfter`).
3. **Quiz answer integrity**: Every `quiz_questions` document must have 2–6 string `choices`, and `answer` must be a member of `choices`.
4. **PII isolation**: User `email` is stored exclusively at `/users/{userId}/private/info` and never in `/users/{userId}`. Only the owner or an admin may read `/users/{userId}` or `/users/{userId}/private/info`.
5. **No self-assigned admin roles**: Users cannot write to `/admins/{uid}` unless they are already verified admins, and `/users/{userId}` forbids any extra `role` / `isAdmin` keys via `hasOnly`.
6. **Append-only practice history**: `practice_attempts` records require `isVerified()` and `userId == request.auth.uid`, enforce server `request.time`, cannot be updated (`allow update: if false`), and may only be read by the owner or an admin (`allow delete` is admin-only).
7. **Strict timestamps & bounded payloads**: All `createdAt` / `updatedAt` fields must equal `request.time`, and every string, list, and ID is strictly bounded.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)

1. **Unverified admin email spoof**: Sign in with `email: "nishansinghagomunda@gmail.com"` and `email_verified: false`, write to `/tricks/t1`.
2. **Self-promotion to admin**: Regular user writes `{ uid: self, email: "me@x.com", addedBy: self, createdAt: serverTimestamp }` to `/admins/{self}`.
3. **Shadow field on user profile**: Owner creates `/users/{self}` with extra key `isAdmin: true`.
4. **Cross-user PII read**: User A calls `get` on `/users/{userB}/private/info`.
5. **Blanket user list scraping**: Regular user calls `list` on `/users`.
6. **Orphaned trick creation**: Admin creates `/tricks/t-orphan` with `subjectId: "division"` (not allowed / nonexistent).
7. **Invalid quiz answer**: Admin creates `/quiz_questions/q-bad` with `choices: ["1", "2"]` and `answer: "99"`.
8. **Attempt ownership spoofing**: User A creates `/practice_attempts/a1` with `userId: userB`.
9. **Attempt tampering**: Owner attempts `update` on `/practice_attempts/{a1}` to flip `isCorrect: true`.
10. **Forged client timestamp**: User creates `/practice_attempts/a2` with `createdAt: "2020-01-01T00:00:00Z"`.
11. **Oversized ID poisoning**: Attacker writes to `/tricks/${"a".repeat(200)}`.
12. **Cross-user attempt listing**: Regular user queries `/practice_attempts` without `where('userId', '==', self)`.

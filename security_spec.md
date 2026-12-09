# mygram Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Ownership**: Every document under `/users/{userId}`, `/users/{userId}/private/{docId}`, and `/users/{userId}/telegramSessions/{sessionId}` can only be read or written by the authenticated user whose verified `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. **Parent Master Gate**: Documents in `/users/{userId}/private/{docId}` and `/users/{userId}/telegramSessions/{sessionId}` require an existing parent `/users/{userId}` document belonging to `request.auth.uid`.
3. **Immutable Ownership & Temporal Integrity**: `uid` and `createdAt`/`connectedAt` are immutable after creation; `createdAt`/`connectedAt`/`updatedAt` must equal `request.time`.
4. **Volumetric & Key Boundaries**: Exact required and allowed key sets (`hasAll` + `hasOnly`), regex-validated IDs, and bounded string lengths matching `firebase-blueprint.json`.
5. **PII Isolation**: Emails and phone numbers reside exclusively in `/users/{userId}/private/{docId}` and never appear in blanket reads or shared collections.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Write**: `request.auth == null` writing `/users/u1` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: `request.auth.uid == 'u1'` with `email_verified: false` writing `/users/u1` -> `PERMISSION_DENIED`.
3. **Cross-User Read (PII Leak)**: `request.auth.uid == 'u2'` reading `/users/u1/private/info` -> `PERMISSION_DENIED`.
4. **Identity Spoofing on Create**: `request.auth.uid == 'u1'` creating `/users/u1` with `{ uid: 'u2', ... }` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection**: Creating `/users/u1` with extra ghost key `isAdmin: true` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Creating `/users/u1/telegramSessions/../../bad` or >128 chars -> `PERMISSION_DENIED`.
7. **Orphaned Subcollection Write**: Creating `/users/u1/private/info` before `/users/u1` exists -> `PERMISSION_DENIED`.
8. **Timestamp Forgery**: Creating `/users/u1` with client-supplied past `createdAt` (`!= request.time`) -> `PERMISSION_DENIED`.
9. **Immutable Field Tampering**: Updating `/users/u1` changing `uid` or `createdAt` -> `PERMISSION_DENIED`.
10. **Value Poisoning (Oversized Bio)**: Updating `/users/u1` with a 500KB `bio` string (`> 240` chars) -> `PERMISSION_DENIED`.
11. **Invalid Enum Injection**: Creating `/users/u1` with `language: 'fr'` (`not in ['en', 'bn']`) -> `PERMISSION_DENIED`.
12. **Blanket List Query**: Authenticated `u2` listing `/users` or `/users/u1/telegramSessions` -> `PERMISSION_DENIED`.

# mygram Firestore Security Specification

## 1. Data Invariants
1. **Strict Ownership**: Every document under `/users/{userId}`, `/users/{userId}/private/{docId}`, `/users/{userId}/telegramSessions/{sessionId}`, `/users/{userId}/chats/{chatId}`, `/users/{userId}/chats/{chatId}/messages/{messageId}`, `/users/{userId}/stories/{storyId}`, `/users/{userId}/wallet/{walletId}`, and `/users/{userId}/wallet/{walletId}/transactions/{txId}` can only be read or written by the authenticated user whose verified `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. **Parent Master Gate**: Subcollections require an existing parent document belonging to `request.auth.uid`.
3. **Immutable Ownership & Temporal Integrity**: `uid`, `ownerUid`, `id`, `fileId`, and `createdAt`/`connectedAt`/`timestamp` are immutable after creation; server timestamps (`request.time`) are enforced on writes.
4. **Volumetric & Key Boundaries**: Exact required and allowed key sets (`hasAll` + `hasOnly`), regex-validated IDs, and bounded string/array lengths matching `firebase-blueprint.json`.
5. **PII Isolation & Public Catalog**: Emails and phone numbers reside exclusively in `/users/{userId}/private/{docId}`. `/publicVideos/{fileId}` holds strictly non-PII media metadata (`fileId`, `ownerUid`, `title`, `mimeType`, `fileSizeBytes`, `mediaKind`, `publishedAt`) readable without login and writable only by the owning verified creator.

## 2. Adversarial Scenarios Covered
1. Unauthenticated or unverified-email writes to any `/users/{userId}/**` or `/publicVideos/{fileId}` -> `PERMISSION_DENIED`.
2. Cross-user read/list/write across `/users/{userId}/chats/**`, `/stories/**`, `/wallet/**`, `/private/**` -> `PERMISSION_DENIED`.
3. Identity spoofing (`uid != request.auth.uid` or `ownerUid != request.auth.uid`) -> `PERMISSION_DENIED`.
4. Shadow fields or oversized payloads (`text > 16000`, `bio > 240`, `reactions > 32`) -> `PERMISSION_DENIED`.
5. ID poisoning (`../`, invalid chars) or timestamp forgery (`createdAt != request.time`) -> `PERMISSION_DENIED`.
6. Deleting or modifying another owner's `/publicVideos/{fileId}` entry -> `PERMISSION_DENIED`.

# mygram

Web messaging application ported from `iyeasin722/BLACK-MESSENGER-ANDROID`, built with React, TypeScript, Tailwind CSS, and Express on Node.js 22.

## Ported Features

- **Multi-Folder Messaging**: Direct chats, Groups, Channels, Saved Messages, and Secret Chats with pinning, muting, unread counters, search, replies, edits, deletions, and emoji reactions.
- **Secret Chats (`tde2e`)**: Key fingerprint display and per-chat self-destruct message timers (`15s`, `30s`, `60s`).
- **Prisma Code Highlighting (`libprisma`)**: In-chat code snippet composer and syntax-highlighted code blocks with copy support.
- **Gram Wallet (`gram-wallet`)**: TON balance & transfer flow, in-chat transfer receipts, and Bag-of-Cells (BoC) envelope validator with SHA-256 message body hash computation.
- **EPK3 v3 Emoji Pack Inspector**: Pack metrics and interactive 3-bit square symmetry & split prediction simulator based on the repository's EPK3 specification.
- **Group Broadcast Stage**: Live audio stage toggle for group and channel rooms.

## Running Locally

```bash
npm install
npm run dev
```

The server listens on `http://0.0.0.0:3000`.

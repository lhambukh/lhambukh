# MeowMail — Product Requirements Document

## Overview
MeowMail is a private mobile-first digital mailbox for **two connected users** to exchange richly formatted **digital letters** (text + image blocks, paper themes, envelope-opening animation). It is NOT a chat, feed, or social app.

Working name: **MeowMail** 🐱💌

## Tech Stack
- **Frontend**: Expo (React Native) + Expo Router + Reanimated
- **Backend**: FastAPI + Motor (MongoDB)
- **Auth**: JWT (Bearer) with Argon2 password hashing (`pwdlib[argon2]`)
- **Storage**: Images stored as base64 data URIs in MongoDB (per user choice)
- **Theme**: Playful cat aesthetic — Yellow `#FFD166`, Green `#06D6A0`, Blue `#3A86FF` on cream `#FDFBF7`

## Auth model (admin-managed registration)
- Only the seeded admin can call `POST /api/auth/register` to create new user accounts.
- Regular users log in via `POST /api/auth/login`.
- Seeded on startup: 1 admin + 2 demo users (`alice`, `bob`) pre-connected.

## Backend REST API (prefix `/api`)
| Method | Path | Notes |
|---|---|---|
| POST | `/auth/login` | Public — returns JWT + user |
| POST | `/auth/register` | Admin-only |
| GET | `/auth/me` | Current user |
| PUT | `/auth/me` | Update display name / avatar_key |
| POST | `/auth/change-password` | Verifies current, sets new |
| POST | `/invitations` | Create pending invite (cancels prior pending) |
| GET | `/invitations/mine` | List my invites |
| DELETE | `/invitations/{id}` | Cancel pending |
| POST | `/invitations/accept` | Body: `{invitation_code}` — creates connection |
| GET | `/connections/mine` | Accepted connections with other user |
| POST | `/letters` | Create draft or sent letter (with blocks) |
| PUT | `/letters/{id}` | Edit draft only |
| POST | `/letters/{id}/send` | Send a draft |
| DELETE | `/letters/{id}` | Delete draft |
| GET | `/letters/inbox` | Received (sent status) newest first |
| GET | `/letters/inbox/unread-count` | `{count}` |
| GET | `/letters/sent` | My sent letters |
| GET | `/letters/drafts` | My drafts |
| GET | `/letters/{id}` | Read one (sender or recipient only) |
| POST | `/letters/{id}/read` | Mark read (recipient only) |

Security: sender/recipient-only reads; sender-only edits/deletes; draft-only edits.

## Frontend routes
- `/` → redirect (auth-aware)
- `/login`
- `/(tabs)/inbox` — filters: All / Unread / Received / Drafts; unread badge; letter cards with sender avatar
- `/(tabs)/write` → pushes to `/letters/compose`
- `/(tabs)/sent`
- `/(tabs)/profile` — avatar picker, invitation code + link, accept code, change display name / password, logout
- `/letters/compose` — block-based composer (text + image blocks, layouts, paper themes, font/color/size/bold/italic/underline/alignment/highlight), preview modal, save-draft, send with confirmation via preview
- `/letters/[id]` — reader with envelope-opening animation (Reanimated), auto-mark-read, reply button

## Key features implemented (MVP)
1. Admin-managed JWT auth + logout
2. Profile with 8 cat avatars, editable display name, change password
3. Invitation code create/copy/cancel + accept-by-code (link URL also copyable)
4. Inbox with filters, unread count, timestamps
5. Composer with block editor: text (font family/size/color/highlight/bold/italic/underline/alignment), image (from gallery, base64, style rounded/square/polaroid, size, caption), reorder / duplicate / delete blocks
6. 7 paper themes (Cream, Sunny, Meadow, Sky, Blush, Minimal, Starry)
7. Full-screen preview + send confirmation
8. Auto-save drafts (1.5s debounce)
9. Letter reader with envelope-opening animation, marks as read on open
10. Reply creates a new letter to the original sender with `reply_to_letter_id`
11. Sent list + Drafts list

## Non-goals (per spec)
No group chat, no public feed, no likes, no follows, no comments, no payments.

## Known behavior
- Images: 5MB base64 cap, gallery upload only (no camera in MVP).
- `/invite/[code]` deep-link screen not built — invitations are accepted via the "Enter a friend's code" flow on the Profile tab.
- Forgot password: not in MVP scope (auth is admin-managed, users don't self-register).

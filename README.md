# FoundIt — Lost and Found Hub

A full-stack Lost & Found web app for students and the school's Lost and Found Office.
**React + Vite** (client) · **Node + Express** (server) · **SQLite** via `better-sqlite3` · Multer uploads · bcrypt · session auth.

## Requirements
- Node.js 20 or newer (22 LTS recommended) and npm
- Internet access for the first `npm install` (better-sqlite3 and bcrypt download prebuilt binaries)

## Install & run

```bash
# 1. install everything (root + server + client)
npm run install:all

# 2. (optional) edit server/.env — change SESSION_SECRET to any long random string

# 3. start backend (http://localhost:5000) and frontend (http://localhost:5173) together
npm run dev
```

Open **http://localhost:5173**.

The SQLite file is created automatically at `server/database/foundit.db` the first time the server starts.
It is reused on every restart (never recreated), and demo accounts are seeded only if missing.
Uploaded images are saved in `server/uploads/`.

### Production-style run
```bash
npm start      # builds the React app, then Express serves API + client on http://localhost:5000
```
(Set `NODE_ENV=production`, a strong `SESSION_SECRET`, and `COOKIE_SECURE=true` when behind HTTPS.)

## Demo credentials (development only)

| Role | Email | Password |
|---|---|---|
| Student | `student@foundit.test` | `student123` |
| Second student (for two-sided testing) | `student2@foundit.test` | `student123` |
| Office Staff | `office@foundit.test` | `office123` |

Office Staff accounts cannot be created from public registration — only seeded/inserted by an administrator.

## Project structure
```
foundit/
├── client/src/
│   ├── components/   Layout (sidebar, topbar, notification bell), ui.jsx, ClaimCard.jsx
│   ├── pages/        Login, Dashboard, ItemsList (Lost/Found/Office Branch), ItemForm, MyReports,
│   │                 ItemDetails, Verify, Messages, Profile, Office* pages, ManageClaims
│   ├── context/      AppContext (auth + toasts)
│   ├── services/     api.js (fetch wrapper)
│   └── App.jsx, main.jsx, index.css
└── server/
    ├── config/       db.js (connection + seed), sessionStore.js (SQLite sessions)
    ├── database/     schema.sql
    ├── controllers/  auth, item, claim, message, notification, stats
    ├── routes/       index.js (all routes + role guards)
    ├── middleware/   auth.js (requireAuth/requireRole), upload.js (Multer)
    └── app.js
```

## How the key features work
- **Roles are enforced on the server.** `requireRole` guards routes; controllers additionally check ownership
  (a student can only edit/delete their own reports; Office Staff can only touch `source = 'office'` items).
- **Community vs Office:** `items.source` is `community` or `office`. Student pages never query office items
  except the Office Branch page, and staff are locked to office items.
- **Unique Identity Verification:** claims are stored in `claims`. The evidence text is returned **only** to the
  authorised reviewer (the finder for community items, Office Staff for office items). Nothing is auto-approved.
  Approving a claim sets the item to *Claimed*, auto-rejects competing pending claims, and notifies everyone involved.
  A partial unique index in SQLite also guarantees only one approved claim per item.
- **Item statuses:** Active → Pending Claim (a claim waits) → Claimed (claim approved) → Resolved (handed over).
  Rejecting the last pending claim returns the item to Active.
- **Notifications & messages** are stored in SQLite and refreshed by polling (15 s / 5 s). No WebSockets.

## API overview (all under `/api`, session cookie required except register/login)
`POST /auth/register|login|logout` · `GET /auth/me` · `PUT /auth/profile|password` ·
`GET /items?type=&source=&q=&category=&date=&status=&mine=` · `GET|PUT|DELETE /items/:id` · `PUT /items/:id/status` ·
`POST /items` (student) · `POST /items/office` (staff) · `POST /items/:id/claims` · `GET /items/:id/claims` ·
`GET /claims/mine` · `GET /claims/office` · `PUT /claims/:id/review` · `POST /claims/:id/approve|reject` ·
`GET|POST /conversations` · `GET|POST /conversations/:id/messages` ·
`GET /notifications` · `POST /notifications/:id/read|read-all` · `GET /stats/student|office`

## Design notes / honest limitations
- "Office Branch" was added to the student sidebar (needed so students can reach office listings).
- Office Staff don't have a Messages page (per the requested nav). Students contact the office through ownership claims;
  messaging is for student ↔ student community items only.
- Profile pictures use a default initials avatar (no avatar upload).
- Sessions are stored in SQLite; there is no rate limiting or email verification — add them before real-world use.
- Passwords/demo credentials are for development only.

## Messaging (updated)

**What changed**
- Chat layout: the chat card is a fixed-height box; only the message list scrolls and the composer stays pinned at the bottom.
- Messages load 30 at a time (newest first) with a **Load older messages** button, so long chats stay fast.
- Image attachments (JPG / JPEG / PNG / WEBP, max 5 MB): paperclip button, preview, replace/remove, click an image to enlarge.
- Sender is always taken from the server-side session; a safety check rejects requests if the browser's login changed in another tab.

**Where things live**
- Images are saved on disk in `server/uploads/messages/` (random file names) and only the path is stored in SQLite (`messages.image_path`).
- `messages` gained two nullable columns, `image_path` and `updated_at`, added automatically and safely on server start
  (`ALTER TABLE ... ADD COLUMN`, existing rows untouched). The database is never recreated.
- Deleting a message deletes its row and its image file. Editing changes only the text, never the image.

**New dependencies:** none (Multer was already installed). **New optional env var:** `MAX_MESSAGE_IMAGE_MB` (default `5`).

**Testing with two accounts.** Browsers share ONE login cookie per site, so two tabs in the same browser are the same login.
Use two different browsers (e.g. Chrome and Edge), or one normal window plus one Incognito/Private window:
log in as `student@foundit.test` in one and `student2@foundit.test` in the other, then open an item posted by the other student and press *Contact Reporter*.

**Automated tests:** `cd server && npm test` (uses a throw-away database; your real one is never touched).


### Local AI image matching

FoundIt includes optional local CLIP image similarity. Install the server dependencies, then run the app as usual. On the first image analysis, Transformers.js downloads and caches `Xenova/clip-vit-base-patch32`; later analyses use the cached model. This uses CPU inference and does not call a paid image-analysis API. See `MATCHING-SYSTEM.md` for behavior and limitations.


## Admin posting permissions

A built-in administrator can sign in using **admin@foundit.test / admin123** and open **Posting Permissions** in the sidebar. New student registrations start with posting permission disabled. The administrator can allow or restrict community listing creation for each student. This restriction is enforced by the Express API as well as the React interface. Office Staff listings (`/items/office`) are separate and are not affected by student posting permissions. The demo student accounts are pre-approved so the sample prototype remains usable.
"# IntroToComp_project" 

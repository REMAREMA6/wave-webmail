# Rebuild Stack Plan

Goal: rebuild this as a real webmail client (not a static clone), with a real IMAP/SMTP backend.

## Current repo (as-is)

- Static HTML/CSS/JS frontend shell (no framework, no build step).
- Modular JS: `app.js`, `mail.js`, `compose.js`, `contacts.js`, `calendar.js`, `tasks.js`, `preferences.js`, `ui.js`, `store.js`.
- `store.js` is the single data access layer. It only reads static gzip+base64 JS `packs` under `data/` via `<script>` tags — no `fetch`, no backend, no send/receive.
- Everything above the store layer (UI, tabs, toolbar, compose/mail/contacts/calendar/tasks behaviour) is reusable as-is.
- To go live: rewrite `store.js` (and the send/move/delete handlers in `mail.js`/`compose.js`) to call a real backend instead of static files.

## Recommended stack (best fit, not necessarily Victor's usual stack)

1. **Frontend**: React + TypeScript + Tailwind.
2. **Backend**: Node.js (Fastify) or Go - Go if you want speed/low memory for IMAP syncing at scale.
3. **IMAP/SMTP**: Go's `go-imap` + `go-message`, or Node's `imapflow` + `nodemailer`.
4. **Database**: PostgreSQL (metadata, threads, search index).
5. **Search**: Postgres full-text, or Meilisearch if mailbox gets large.
6. **Queue/sync worker**: separate background worker process for IMAP IDLE/sync, decoupled from the web server.
7. **Object storage**: S3-compatible (attachments).

Go is the stronger pick for the mail engine itself; everything else can stay in a more familiar stack (Next.js API routes + Supabase for auth/storage is a valid alternative if speed at scale isn't a priority yet).

## Open questions

- Which email provider(s) to support first (Gmail via OAuth, generic IMAP/SMTP, or both)?
- Single-user or multi-user from day one?
- Keep the existing static UI files as a visual reference only, or port them into the new React frontend piece by piece?

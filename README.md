# Wave Webmail — static clone

A stand-alone static rebuild of the captured Wave Webmail (`mail.wavecable.com`)
account. Own HTML, CSS and JavaScript; all mailbox data is stored locally under
`data/`. No network calls, no backend, no live-site references.

## Open

Open `index.html` directly in a browser. Every data pack is loaded with a
`<script>` tag, so the mailbox renders from `file://` as well.

Or serve the folder:

```bash
python3 -m http.server 4173 --bind 127.0.0.1 --directory /home/lordwhitefire/wave-webmail
# http://127.0.0.1:4173/
```

## What is in the snapshot

- **8 mail folders** (real Wave folder IDs preserved):
  Inbox `2` (2 total / 2 unread), Sent `5` (201), Drafts `6` (0), Junk `4` (0),
  Trash `3` (128), Archive `148038` (0), James Bark `147614` (0),
  junk mail `259` (0).
- **331 messages**, every one with a captured body: 328 `text/html` and
  3 plaintext-only (rendered through the same safe HTML path). Rows show From,
  Subject + snippet, Folder, Size and Received, plus unread / flag / attachment
  markers. Lists render in pages of 100 and load the next page on scroll
  (Sent = 201, Trash = 128, Emailed Contacts = 9,948).
- **Contacts**: 45 addressbook contacts (folder `258`), 7 Recent Addresses
  (`257`), 9,948 Emailed Contacts (`13`), plus contact Trash (`3`).
- **Preferences / account data**: 139 captured account attributes, 1 captured
  signature, 2 captured identities, 0 captured filter rules, empty captured
  calendar and task lists. Captured metadata is kept as-is, including the
  unusual/spam-like identity names, signatures and messages.
- **12 Preferences panes**: General, Accounts, Mail, Calendar, Tasks, Contacts,
  Filters, Signatures, Auto Reply, Trusted Addresses, Import / Export,
  Shortcuts. Includes all captured Calendar/Tasks preference keys.
- **Calendar**: mini calendar, Day / Work Week / Week / Month / List views,
  toolbar navigation and Today, new / edit / delete appointments, all-day
  toggle, notes; events stored in `MailStore.prefs.calendar` for the session.
- **Tasks**: list with status / priority / due date / % complete / completed
  columns; New / Edit / Delete / Mark Complete / reopen / Actions; stored in
  `MailStore.prefs.tasks` for the session.
- **Mail behaviour in memory**: compose / reply / reply-all / forward, send
  (adds to Sent), save draft, message tabs with external-image blocking,
  attachment metadata, search, reading-pane modes (off / right / bottom), mail
  move (incl. all Wave folders), Spam → Junk, tag, delete → Trash, flag,
  read/unread, new folder/tag, contact CRUD / search / move / trash / group,
  preference Save / Cancel / Undo, sign-out / sign-in. Changes are session-only;
  reload restores the snapshot.

## Screen map

| Surface | Notes |
|---|---|
| Top links | `Modern Web Client`, `Change Password`, `Help`, `Sign Out` (right, blue links) |
| Topbar | Astound Wave logo, search type menu (Mail / Contacts), search field + Search button, account name menu with email / Change Password / Product Help / Sign Out |
| App tabs | Mail / Contacts / Calendar / Tasks / Preferences + refresh |
| Mail sidebar | New Message (+ caret), 8 Wave folders with captured Wave folder icons and unread counts, Searches, Tags |
| Mail toolbar | Edit, Reply, Reply to All, Forward, Delete, Spam, Move, Tag, Actions, meta counter, Read More, View |
| Message view | Dynamic tab per message with Close / actions, external-image bar, body iframe auto-height, attachment metadata chips |
| Compose | Dynamic tab; From identity (captured identities), To / Cc / Bcc chips, Subject, rich editor, attachment bar; Send / Save Draft / Cancel |
| Contacts | Lists Contacts / Recent Addresses / Emailed Contacts / Trash with counts; list + details + new/edit form + search + group dialog |
| Calendar | Mini calendar, calendar checkbox, Day / Work Week / Week / Month / List views, appointment dialog |
| Tasks | Task list sidebar, toolbar, sortable rows with complete checkbox, task dialog |
| Preferences | 12 panes backed by captured attributes; Save / Cancel / Undo; signature/identity changes apply to new compose/message views |
| Sign out | Overlay card with Wave logo and Sign In form |

## Files (every swap point is separated)

```
index.html                  page skeleton + app views
css/tokens.css              brand palette, fonts, layout tokens
css/app.css                 component styling, calendar/tasks/prefs
js/ui.js                    DOM, toast, dialog, menu and formatter helpers
js/icons.js                 inline SVG icon set + Wave bitmap folder icons
js/store.js                 data access layer (pack loader, lists, bodies, contacts, prefs)
js/app.js                   shell: tabs, search target, refresh, sign-out/sign-in, title
js/mail.js                  folders, toolbar, list, message tab, reading pane, search, actions
js/compose.js               compose tab (new / reply / reply-all / forward / draft)
js/contacts.js              contacts app
js/calendar.js              calendar app
js/tasks.js                 tasks app
js/preferences.js           preferences app (Wave tabs + captured preference keys)
assets/                     wave-logo.svg, favicon.ico, Wave folder/icon bitmaps
data/catalog.js             account, folders, snapshot metadata (plain JS)
data/prefs.js               attrs, signatures, identities, filters, calendar, tasks (plain JS)
data/lists/<fid>.js         folder rows, gzip+base64 JS pack
data/bodies/<fid>/<nnn>.js  20 message bodies per chunk, gzip+base64 JS pack
data/contacts.js            contacts / recent / emailed contacts, gzip+base64 JS pack
README.md
```

### How to adapt it

| Change | Where |
|---|---|
| Logo | replace `assets/wave-logo.svg` (HTML uses 193×64; sign-out 174×58) |
| Favicon | replace `assets/favicon.ico` |
| Folder icons | replace `assets/folder-*.png`, `assets/icon-*.png` |
| Brand colours, fonts, sizes | `css/tokens.css` (`--brand`, `--accent`, `--row-selected`, `--font`, …) |
| App name | `data/catalog.js` → `appName` (titles, dialogs, compose/preferences/sign-out pick it up) |
| User / account | `data/catalog.js` → `user`; `data/prefs.js` identities/attrs |
| Folder labels / order / icons | `data/catalog.js` → `folders` (IDs stay keyed to `data/lists/<fid>.js`) |
| Preferences, signatures, identities, filters, calendar, tasks | `data/prefs.js` |
| Mail folder rows | regenerate `data/lists/*.js` with `scrape-workspace/scripts/build_deliverable_data.py` |
| Message bodies | regenerate `data/bodies/` with the same builder |
| Contacts | regenerate `data/contacts.js` with the same builder |
| Behaviour / UI | `js/mail.js`, `js/compose.js`, `js/contacts.js`, `js/calendar.js`, `js/tasks.js`, `js/preferences.js`, `js/app.js`, `css/app.css` |

Data packs are regenerated from the capture workspace by:

```bash
/home/lordwhitefire/piper/venv/bin/python3 scrape-workspace/scripts/build_deliverable_data.py
/home/lordwhitefire/piper/venv/bin/python3 scrape-workspace/scripts/verify_deliverable_data.py
```

The deliverable itself needs none of that workspace at runtime; it is a plain
folder you can copy, serve or re-skin. The raw captures live only under
`scrape-workspace/` (private, not part of the served site).

## Snapshot notes

- List dates are formatted relative to the captured snapshot time in
  `data/catalog.js` → `snapshot.now`, not the system clock.
- Opening an unread message decrements the sidebar/title unread count, matching
  the live behaviour; reload restores the initial counts.
- Folder IDs overlap standard Zimbra IDs: Inbox `2`, Sent `5`, Trash `3`,
  Junk `4`, Drafts `6`; custom folders Archive `148038`, James Bark `147614`,
  junk mail `259`. Contacts: addressbook `258`, RecentAddresses `257`,
  Emailed Contacts `13`, Trash `3`.
- There is no login backend, mail sending or sync — all mutations are in-memory
  demo state as in a static clone.

## Repository copy

The `.gitignore` keeps `scrape-workspace/` and the bulky mailbox packs
(`data/lists/`, `data/bodies/`) out of a repository copy; code, assets and the
small metadata packs (`data/catalog.js`, `data/prefs.js`, `data/contacts.js`)
are the files intended for Git. This repository has its own root at
`/home/lordwhitefire/wave-webmail/` (nothing shared with GCI or other repos).
Git initialization/commit is pending owner approval; nothing has been pushed
or deployed.

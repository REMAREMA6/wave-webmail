# Back office

Holds the Google OAuth client and Gmail accounts, and sends through the Gmail API (HTTPS, no SMTP).

## Host settings (Render web service, root directory `backoffice`)
- Build: `npm install` · Start: `npm start`
- `DATABASE_URL`: a Postgres connection string (Neon)
- `ADMIN_PASSWORD` (optional): your sign-in password. Without it anyone with the link can use the back office, so set it before real use.

## After it starts
1. In Google Cloud: enable the Gmail API, make a "Web application" OAuth client, and add the redirect URI shown on the back office page. Publish the app (in "Testing", sign-ins expire after 7 days).
2. Sign in to the back office and save the client ID and secret.
3. On the mail site, press "Create account", then add your Gmail under Preferences, Accounts.

## Accounts
- Each person signs up with a username and password and sees only their own Gmail, contacts, calendar, tasks and settings.
- The first account created takes over everything made before accounts existed, so the owner signs up first.
- Sign-up closes after 5 accounts (`MAX_USERS` on the host changes this).
- Forgot password: in the back office, under People, press **Create recovery link** and send the link to that person. It works once, only with their username, for 24 hours. A newer link replaces it.
- The link opens `https://larkfield-mail.pages.dev`; set `FRONT_URL` if the mail site moves.
- Accounts made earlier with an email address sign in with that address as the username.
- The stop list, the footer and the wait between emails are shared settings in the back office. The wait applies to each person separately.

## Deploying the accounts change
Merge its pull request into `cloudflare-frontend`, then pull request #24 into `feature/gmail-send` (the back office). Then create your account straight away.

## Limits
A free Render service sleeps after about 15 minutes without visitors. Queued emails are saved and continue when it wakes.

## Tests
`npm test` needs `DATABASE_URL` (a throwaway database: it drops the tables) and `ADMIN_PASSWORD`. Google is faked.

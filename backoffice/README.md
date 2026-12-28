# Back office

Holds the Google OAuth client and Gmail accounts, and sends through the Gmail API (HTTPS, no SMTP).

## Host settings (Render web service, root directory `backoffice`)
- Build: `npm install` · Start: `npm start`
- `DATABASE_URL`: a Postgres connection string (Neon)
- `ADMIN_PASSWORD` (optional): your sign-in password. Without it anyone with the link can use the back office, so set it before real use.

## After it starts
1. In Google Cloud: enable the Gmail API, make a "Web application" OAuth client, and add the redirect URI shown on the back office page. Publish the app (in "Testing", sign-ins expire after 7 days).
2. Sign in, save the client ID and secret, optionally set a front-site password, add Gmail accounts.

## Front site (Vercel, root directory `frontend-next`)
Set `BACKOFFICE_URL` to the back office address. `/api/*` is passed through by the server.

## Limits
A free Render service sleeps after about 15 minutes without visitors. Queued emails are saved and continue when it wakes.

## Tests
`npm test` needs `DATABASE_URL` (a throwaway database: it drops the tables) and `ADMIN_PASSWORD`. Google is faked.

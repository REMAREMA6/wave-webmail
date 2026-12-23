export const SCOPES = "openid email https://www.googleapis.com/auth/gmail.send";

export function authUrl(clientId: string, redirectUri: string, state: string) {
  const q = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPES,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

export class GoogleError extends Error {
  kind: "reconnect" | "limit" | "other";
  constructor(message: string, kind: "reconnect" | "limit" | "other" = "other") {
    super(message);
    this.kind = kind;
  }
}

async function tokenRequest(params: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(30_000),
  });
  const data: any = await res.json();
  if (!res.ok) {
    throw new GoogleError(
      data.error_description || data.error || `Google ${res.status}`,
      data.error === "invalid_grant" ? "reconnect" : "other",
    );
  }
  return data;
}

export async function exchangeCode(code: string, clientId: string, clientSecret: string, redirectUri: string) {
  const data = await tokenRequest({
    code, client_id: clientId, client_secret: clientSecret,
    redirect_uri: redirectUri, grant_type: "authorization_code",
  });
  if (!String(data.scope).includes("gmail.send")) {
    throw new GoogleError("The send permission was not ticked. Connect again and allow sending.");
  }
  // The id_token came straight from Google over TLS, so reading its payload is enough.
  const claims = JSON.parse(Buffer.from(data.id_token.split(".")[1], "base64url").toString());
  return { email: String(claims.email), refreshToken: String(data.refresh_token) };
}

const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
const header = (s: string) =>
  /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString("base64")}?=`;

export function buildMime(from: string, to: string, subject: string, body: string) {
  return [
    `From: ${oneLine(from)}`,
    `To: ${oneLine(to)}`,
    `Subject: ${header(oneLine(subject))}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(body).toString("base64").replace(/.{76}/g, "$&\r\n"),
  ].join("\r\n");
}

export async function sendMail(
  creds: { clientId: string; clientSecret: string; refreshToken: string },
  mail: { from: string; to: string; subject: string; body: string },
) {
  const { access_token } = await tokenRequest({
    client_id: creds.clientId, client_secret: creds.clientSecret,
    refresh_token: creds.refreshToken, grant_type: "refresh_token",
  });
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { authorization: `Bearer ${access_token}`, "content-type": "application/json" },
    body: JSON.stringify({ raw: Buffer.from(buildMime(mail.from, mail.to, mail.subject, mail.body)).toString("base64url") }),
    signal: AbortSignal.timeout(30_000),
  });
  if (res.ok) return;
  const data: any = await res.json().catch(() => ({}));
  const message = data.error?.message || `Gmail ${res.status}`;
  const limited = res.status === 429 || /rate ?limit|quota|sending limit/i.test(message);
  throw new GoogleError(message, limited ? "limit" : res.status === 401 ? "reconnect" : "other");
}

export const SCOPES = "openid email https://www.googleapis.com/auth/gmail.modify";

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
  if (!String(data.scope).includes("gmail.modify")) {
    throw new GoogleError("The Gmail permission was not ticked. Connect again and tick it.");
  }
  // The id_token came straight from Google over TLS, so reading its payload is enough.
  const claims = JSON.parse(Buffer.from(data.id_token.split(".")[1], "base64url").toString());
  return { email: String(claims.email), refreshToken: String(data.refresh_token) };
}

const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
const header = (s: string) =>
  /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString("base64")}?=`;

export type Attachment = { name: string; type: string; data: Buffer };

export const MAX_FILES_BYTES = 3 * 1024 * 1024;

/** Builds a "From" header: just the email with no name, or "Name" <email> when one is given. */
export function fromHeader(name: string, email: string): string {
  const n = oneLine(name).replace(/"/g, "").trim();
  if (!n) return email;
  const encoded = header(n);
  return encoded === n ? `"${n}" <${email}>` : `${encoded} <${email}>`;
}

/** Files picked on the front site arrive as base64 text. */
export function readFiles(value: unknown): Attachment[] {
  if (!Array.isArray(value)) return [];
  const files = value.map((f: any) => ({
    name: oneLine(String(f?.name ?? "")) || "file",
    type: /^[\w.+-]+\/[\w.+-]+$/.test(String(f?.type)) ? String(f.type) : "application/octet-stream",
    data: Buffer.from(String(f?.data ?? ""), "base64"),
  }));
  return files;
}

const base64 = (b: Buffer) => b.toString("base64").replace(/.{76}/g, "$&\r\n");

export function buildMime(
  from: string, to: string, subject: string, body: string,
  extra: { cc?: string; replyTo?: string; inReplyTo?: string; references?: string; attachments?: Attachment[] } = {},
) {
  const headers = [
    `From: ${oneLine(from)}`,
    `To: ${oneLine(to)}`,
    ...(extra.cc ? [`Cc: ${oneLine(extra.cc)}`] : []),
    ...(extra.replyTo ? [`Reply-To: ${oneLine(extra.replyTo)}`] : []),
    `Subject: ${header(oneLine(subject))}`,
    ...(extra.inReplyTo ? [`In-Reply-To: ${oneLine(extra.inReplyTo)}`] : []),
    ...(extra.references ? [`References: ${oneLine(extra.references)}`] : []),
    "MIME-Version: 1.0",
  ];
  const text = ['Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", base64(Buffer.from(body))];
  if (!extra.attachments?.length) return [...headers, ...text].join("\r\n");
  const b = "part-" + Math.random().toString(36).slice(2);
  const parts = extra.attachments.flatMap((f) => [
    `--${b}`,
    `Content-Type: ${oneLine(f.type)}`,
    `Content-Disposition: attachment; filename="${header(oneLine(f.name).replace(/"/g, ""))}"`,
    "Content-Transfer-Encoding: base64",
    "",
    base64(f.data),
  ]);
  return [...headers, `Content-Type: multipart/mixed; boundary="${b}"`, "", `--${b}`, ...text, ...parts, `--${b}--`].join("\r\n");
}

export async function accessToken(clientId: string, clientSecret: string, refreshToken: string): Promise<string> {
  const data = await tokenRequest({
    client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token",
  });
  return data.access_token;
}

export async function sendMail(
  creds: { clientId: string; clientSecret: string; refreshToken: string },
  mail: { from: string; to: string; subject: string; body: string; replyTo?: string; attachments?: Attachment[] },
) {
  const token = await accessToken(creds.clientId, creds.clientSecret, creds.refreshToken);
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      raw: Buffer.from(buildMime(mail.from, mail.to, mail.subject, mail.body, {
        replyTo: mail.replyTo, attachments: mail.attachments,
      })).toString("base64url"),
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (res.ok) return;
  const data: any = await res.json().catch(() => ({}));
  const message = data.error?.message || `Gmail ${res.status}`;
  const limited = res.status === 429 || /rate ?limit|quota|sending limit/i.test(message);
  throw new GoogleError(message, limited ? "limit" : res.status === 401 ? "reconnect" : "other");
}

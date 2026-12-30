import { db, getSettings } from "./db.ts";
import { decrypt } from "./crypto.ts";
import { accessToken, buildMime, fromHeader, readFiles, GoogleError, type Attachment } from "./google.ts";

export class NotFound extends Error {}
type Account = { id: number; email: string; token: string };

const tokens = new Map<string, { value: string; until: number }>();

async function accounts(userId: number, id?: number): Promise<Account[]> {
  const { rows } = await db.query(
    "select id, email, token from accounts where user_id = $1 and status = 'ok' and ($2::int is null or id = $2) order by email",
    [userId, id ?? null]);
  return rows;
}

export async function account(userId: number, id: number) {
  // A missing id must not fall back to "any account".
  const [a] = Number.isInteger(id) ? await accounts(userId, id) : [];
  if (!a) throw new NotFound("That Gmail account is not connected.");
  return a;
}

async function gmail(a: Account, path: string, method = "GET", body?: unknown): Promise<any> {
  let t = tokens.get(a.token);
  if (!t || t.until < Date.now()) {
    const s = await getSettings();
    try {
      const value = await accessToken(s.client_id, decrypt(s.client_secret), decrypt(a.token));
      t = { value, until: Date.now() + 45 * 60_000 };
    } catch (e) {
      if (e instanceof GoogleError && e.kind === "reconnect") {
        await db.query("update accounts set status = 'reconnect' where id = $1", [a.id]);
      }
      throw e;
    }
    tokens.set(a.token, t);
  }
  const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, {
    method,
    headers: { authorization: `Bearer ${t.value}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  if (res.status === 204) return {};
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data.error?.message || `Gmail ${res.status}`;
    const limited = res.status === 429 || /rate ?limit|quota|sending limit/i.test(message);
    throw new GoogleError(message, limited ? "limit" : res.status === 401 ? "reconnect" : "other");
  }
  return data;
}

const FOLDERS: Record<string, { label?: string; q?: string }> = {
  inbox: { label: "INBOX" },
  sent: { label: "SENT" },
  drafts: { label: "DRAFT" },
  junk: { label: "SPAM" },
  trash: { label: "TRASH" },
  archive: { q: "-in:inbox -in:sent -in:drafts -in:chats" },
  all: {},
};

const head = (m: any, name: string): string =>
  m.payload?.headers?.find((h: any) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";

// Gmail hands snippets back HTML-escaped, often padded with invisible characters that newsletters add.
const tidy = (s: string) =>
  s.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|nbsp);/gi, (whole, e: string) => {
    if (e[0] !== "#") return ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " } as Record<string, string>)[e.toLowerCase()];
    const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  }).replace(/[\u00ad\u034f\u200b-\u200f\u2007\u2060\ufeff]/g, "").replace(/\s+/g, " ").trim();

function summary(a: Account, m: any, attached: Set<string>) {
  const labels: string[] = m.labelIds ?? [];
  return {
    id: m.id as string,
    threadId: m.threadId as string,
    accountId: a.id,
    account: a.email,
    from: head(m, "From"),
    to: head(m, "To"),
    subject: head(m, "Subject") || "(no subject)",
    snippet: tidy(String(m.snippet ?? "")),
    date: Number(m.internalDate),
    size: Number(m.sizeEstimate ?? 0),
    unread: labels.includes("UNREAD"),
    flagged: labels.includes("STARRED"),
    attachment: attached.has(m.id),
    labels,
  };
}

/** Newest messages of a folder or tag, from one account or all of them. */
export async function list(userId: number, opts: { folder: string; accountId?: number; q?: string; tag?: string; limit: number }) {
  const folder = FOLDERS[opts.folder] ?? FOLDERS.all;
  const errors: string[] = [];
  const per = await Promise.all((await accounts(userId, opts.accountId)).map(async (a) => {
    try {
      const params = new URLSearchParams({ maxResults: String(opts.limit) });
      if (opts.tag) {
        const label = (await gmail(a, "labels")).labels.find((l: any) => l.name === opts.tag);
        if (!label) return [];
        params.append("labelIds", label.id);
      } else if (folder.label) {
        params.append("labelIds", folder.label);
      }
      const q = [folder.q, opts.q].filter(Boolean).join(" ");
      if (q) params.set("q", q);
      if (opts.folder === "junk" || opts.folder === "trash") params.set("includeSpamTrash", "true");
      const found: any[] = (await gmail(a, `messages?${params}`)).messages ?? [];
      // Ask Gmail which of these have attachments, so the paperclip matches the "With attachments" search.
      const withFiles = new URLSearchParams(params);
      withFiles.set("q", [q, "has:attachment"].filter(Boolean).join(" "));
      const attached = new Set<string>(
        found.length ? ((await gmail(a, `messages?${withFiles}`)).messages ?? []).map((m: any) => m.id) : []);
      const wanted = "metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject";
      const out = [];
      // A few at a time, to stay inside Gmail's per-second quota.
      for (let i = 0; i < found.length; i += 8) {
        out.push(...await Promise.all(found.slice(i, i + 8).map(async (m) =>
          summary(a, await gmail(a, `messages/${m.id}?format=metadata&${wanted}`), attached))));
      }
      return out;
    } catch (e) {
      errors.push(`${a.email}: ${(e as Error).message}`);
      return [];
    }
  }));
  // Each account returns up to the limit, so cut the merged list back to the page size asked for.
  return { messages: per.flat().sort((x, y) => y.date - x.date).slice(0, opts.limit), errors };
}

const decode = (data: string) => Buffer.from(data, "base64url").toString("utf8");
const plain = (html: string) =>
  html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, "").replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\n\s*\n\s*\n+/g, "\n\n").trim();

/** One message with its text. HTML mail is reduced to plain text, so nothing in it can run. */
export async function read(userId: number, accountId: number, id: string) {
  const a = await account(userId, accountId);
  const m = await gmail(a, `messages/${encodeURIComponent(id)}?format=full`);
  let text = "", html = "";
  const attachments: { id: string; name: string; type: string; size: number }[] = [];
  (function walk(p: any) {
    if (!p) return;
    if (p.filename && p.body?.attachmentId) {
      attachments.push({ id: p.body.attachmentId, name: p.filename, type: p.mimeType, size: p.body.size });
    } else if (p.mimeType === "text/plain" && p.body?.data) text += decode(p.body.data);
    else if (p.mimeType === "text/html" && p.body?.data) html += decode(p.body.data);
    p.parts?.forEach(walk);
  })(m.payload);
  const all: any[] = (await gmail(a, "labels")).labels;
  return {
    ...summary(a, m, new Set()),
    tags: all.filter((l) => l.type === "user" && (m.labelIds ?? []).includes(l.id)).map((l) => l.name as string),
    cc: head(m, "Cc"),
    replyTo: head(m, "Reply-To"),
    messageId: head(m, "Message-ID"),
    references: head(m, "References"),
    body: text || plain(html),
    attachment: attachments.length > 0,
    attachments,
  };
}

export async function attachment(userId: number, accountId: number, id: string, attachmentId: string) {
  const a = await account(userId, accountId);
  const data = await gmail(a, `messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attachmentId)}`);
  return Buffer.from(data.data, "base64url");
}

async function labelId(a: Account, name: string) {
  const found = (await gmail(a, "labels")).labels.find((l: any) => l.name === name);
  return found?.id ?? (await gmail(a, "labels", "POST", { name })).id;
}

const CHANGES: Record<string, { add?: string[]; remove?: string[] }> = {
  read: { remove: ["UNREAD"] },
  unread: { add: ["UNREAD"] },
  flag: { add: ["STARRED"] },
  unflag: { remove: ["STARRED"] },
  spam: { add: ["SPAM"], remove: ["INBOX"] },
  notspam: { add: ["INBOX"], remove: ["SPAM"] },
  archive: { remove: ["INBOX"] },
  inbox: { add: ["INBOX"] },
};

export async function act(userId: number, accountId: number, id: string, action: string, tag?: string) {
  const a = await account(userId, accountId);
  const path = `messages/${encodeURIComponent(id)}`;
  if (action === "trash") return void await gmail(a, `${path}/trash`, "POST");
  if (action === "untrash") {
    // Gmail leaves a restored message in the archive, so put received mail back in the Inbox.
    const restored = await gmail(a, `${path}/untrash`, "POST");
    const labels: string[] = restored.labelIds ?? [];
    if (!labels.includes("SENT") && !labels.includes("DRAFT")) {
      await gmail(a, `${path}/modify`, "POST", { addLabelIds: ["INBOX"], removeLabelIds: [] });
    }
    return;
  }
  let change = CHANGES[action];
  if ((action === "tag" || action === "untag") && tag) {
    const ids = [await labelId(a, tag)];
    change = action === "tag" ? { add: ids } : { remove: ids };
  }
  if (!change) throw new NotFound("Unknown action.");
  await gmail(a, `${path}/modify`, "POST", { addLabelIds: change.add ?? [], removeLabelIds: change.remove ?? [] });
}

export async function tags(userId: number) {
  const names = new Set<string>();
  for (const a of await accounts(userId)) {
    try {
      for (const l of (await gmail(a, "labels")).labels) if (l.type === "user") names.add(l.name);
    } catch {}
  }
  return [...names].sort();
}

export async function createTag(userId: number, name: string) {
  for (const a of await accounts(userId)) await labelId(a, name);
}

/** Unread and draft totals shown beside the folders. */
export async function counts(userId: number, accountId?: number) {
  const out = { inbox: 0, junk: 0, drafts: 0 };
  await Promise.all((await accounts(userId, accountId)).map(async (a) => {
    try {
      const [inbox, junk, drafts] = await Promise.all(["INBOX", "SPAM", "DRAFT"].map((l) => gmail(a, `labels/${l}`)));
      out.inbox += inbox.messagesUnread ?? 0;
      out.junk += junk.messagesUnread ?? 0;
      out.drafts += drafts.messagesTotal ?? 0;
    } catch {}
  }));
  return out;
}

export type Outgoing = {
  accountId: number; to: string; cc?: string; subject: string; body: string;
  /** Name to show alongside the sending account's email. Left out, the recipient sees only the bare email. */
  name?: string;
  /** Where replies should go instead of the sending account. replyToEmail with no replyToName shows as a bare address. */
  replyToName?: string; replyToEmail?: string;
  threadId?: string; inReplyTo?: string; references?: string;
  /** Attachments carried over from the message being forwarded. */
  forwardOf?: string;
  draftId?: string; draft?: boolean;
  /** Files picked on the front site. */
  files?: unknown;
};

/** Sends one message now (replies, forwards), or saves it as a draft. */
export async function write(userId: number, mail: Outgoing) {
  const a = await account(userId, mail.accountId);
  const attachments: Attachment[] = [];
  if (mail.forwardOf) {
    const original = await read(userId, a.id, mail.forwardOf);
    for (const f of original.attachments) {
      attachments.push({ name: f.name, type: f.type, data: await attachment(userId, a.id, mail.forwardOf, f.id) });
    }
  }
  attachments.push(...readFiles(mail.files));
  if (attachments.reduce((n, f) => n + f.data.length, 0) > 25 * 1024 * 1024) throw new Error("The attachments are too large.");
  const from = mail.name ? fromHeader(mail.name, a.email) : a.email;
  const replyToEmail = (mail.replyToEmail ?? "").trim();
  const replyTo = replyToEmail ? fromHeader(mail.replyToName ?? "", replyToEmail) : undefined;
  const raw = Buffer.from(buildMime(from, mail.to, mail.subject, mail.body, {
    cc: mail.cc, replyTo, inReplyTo: mail.inReplyTo, references: mail.references, attachments,
  })).toString("base64url");
  const message = { raw, ...(mail.threadId ? { threadId: mail.threadId } : {}) };
  if (mail.draft) {
    const existing = mail.draftId && await draftFor(a, mail.draftId);
    if (existing) await gmail(a, `drafts/${existing}`, "PUT", { message });
    else await gmail(a, "drafts", "POST", { message });
    return;
  }
  await gmail(a, "messages/send", "POST", message);
  if (mail.draftId) await discard(userId, a.id, mail.draftId);
}

/** Gmail wants the draft's own id; the list gives message ids. */
async function draftFor(a: Account, messageId: string): Promise<string | undefined> {
  const found = (await gmail(a, "drafts?maxResults=500")).drafts ?? [];
  return found.find((d: any) => d.message.id === messageId)?.id;
}

export async function discard(userId: number, accountId: number, messageId: string) {
  const a = await account(userId, accountId);
  const id = await draftFor(a, messageId);
  if (id) await gmail(a, `drafts/${id}`, "DELETE");
}

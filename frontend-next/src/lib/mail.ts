export type Message = {
  id: string;
  threadId: string;
  accountId: number;
  account: string;
  from: string;
  to: string;
  subject: string;
  snippet: string;
  date: number;
  size: number;
  unread: boolean;
  flagged: boolean;
  attachment: boolean;
  labels: string[];
};

export type FullMessage = Message & {
  cc: string;
  replyTo: string;
  messageId: string;
  references: string;
  body: string;
  tags: string[];
  attachments: { id: string; name: string; type: string; size: number }[];
};

/** "Ann Lee <ann@x.com>" -> "Ann Lee" */
export function displayName(address: string) {
  return address.replace(/<[^>]*>/, "").replace(/"/g, "").trim() || address.replace(/[<>]/g, "");
}

/** Every address in a header, without names. */
export function addresses(header: string): string[] {
  return header.match(/[^\s<>,;"']+@[^\s<>,;"']+\.[^\s<>,;"']+/g) ?? [];
}

export type Draft = {
  /** Empty for a new message that the accounts may take turns sending. */
  accountId: string;
  to: string;
  cc: string;
  subject: string;
  body: string;
  /** Shown alongside the sending account's email. Left blank, the recipient sees only the bare email. */
  name?: string;
  /** Set on replies, forwards and saved drafts: these go out at once, as one email. */
  direct: boolean;
  title: string;
  threadId?: string;
  inReplyTo?: string;
  references?: string;
  forwardOf?: string;
  draftId?: string;
};

export function newDraft(signature: string, to = ""): Draft {
  return { accountId: "", to, cc: "", subject: "", body: signature ? `\n\n${signature}` : "", direct: false, title: "New Message" };
}

const quote = (m: FullMessage) => m.body.split("\n").map((line) => "> " + line).join("\n");

export function reply(m: FullMessage, all: boolean, signature: string): Draft {
  const own = (a: string) => a.toLowerCase() === m.account.toLowerCase();
  const sentByMe = addresses(m.from).some(own);
  const main = sentByMe ? addresses(m.to) : addresses(m.replyTo || m.from);
  const others = all
    ? [...addresses(m.to), ...addresses(m.cc)].filter((a) => !own(a) && !main.includes(a))
    : [];
  return {
    accountId: String(m.accountId),
    to: main.join(", "),
    cc: [...new Set(others)].join(", "),
    subject: /^re:/i.test(m.subject) ? m.subject : `Re: ${m.subject}`,
    body: `\n\n${signature ? signature + "\n\n" : ""}On ${new Date(m.date).toLocaleString()}, ${displayName(m.from)} wrote:\n${quote(m)}`,
    direct: true,
    title: all ? "Reply to All" : "Reply",
    threadId: m.threadId,
    inReplyTo: m.messageId,
    references: `${m.references} ${m.messageId}`.trim(),
  };
}

export function forward(m: FullMessage, signature: string): Draft {
  return {
    accountId: String(m.accountId),
    to: "",
    cc: "",
    subject: /^fwd:/i.test(m.subject) ? m.subject : `Fwd: ${m.subject}`,
    body: `\n\n${signature ? signature + "\n\n" : ""}---------- Forwarded message ----------\nFrom: ${m.from}\nDate: ${new Date(m.date).toLocaleString()}\nSubject: ${m.subject}\nTo: ${m.to}\n\n${m.body}`,
    direct: true,
    title: "Forward",
    forwardOf: m.attachments.length ? m.id : undefined,
  };
}

export function editDraft(m: FullMessage): Draft {
  return {
    accountId: String(m.accountId),
    to: m.to,
    cc: m.cc,
    subject: m.subject === "(no subject)" ? "" : m.subject,
    body: m.body,
    direct: true,
    title: "Edit Draft",
    threadId: m.threadId,
    forwardOf: m.attachments.length ? m.id : undefined,
    draftId: m.id,
  };
}

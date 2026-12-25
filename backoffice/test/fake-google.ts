// Stands in for Google's endpoints so the flow can be tested without real credentials.
const real = globalThis.fetch;
export const outbox: string[] = [];
export const mailbox = new Map<string, { labels: string[]; raw: string }>([
  ["m1", { labels: ["INBOX", "UNREAD"], raw: "" }],
]);
export const labels = [{ id: "INBOX", name: "INBOX", type: "system" }];
export const drafts: { id: string; message: { id: string } }[] = [];
const b64 = (s: string) => Buffer.from(s).toString("base64url");

function gmail(method: string, path: string, q: URLSearchParams, body: any): Response {
  const [kind, id, verb, extra] = path.split("/");
  if (kind === "labels" && id) return Response.json({ messagesUnread: 1, messagesTotal: drafts.length });
  if (kind === "labels") {
    if (method === "POST") labels.push({ id: "L" + labels.length, name: body.name, type: "user" });
    return Response.json(method === "POST" ? labels.at(-1) : { labels });
  }
  if (kind === "drafts") {
    if (method === "POST") drafts.push({ id: "d" + drafts.length, message: { id: "dm" + drafts.length } });
    if (method === "DELETE") drafts.splice(drafts.findIndex((d) => d.id === id), 1);
    return Response.json({ drafts });
  }
  if (id === "send") {
    outbox.push(Buffer.from(body.raw, "base64url").toString());
    return Response.json({ id: "1" });
  }
  if (!id) {
    const wanted = q.getAll("labelIds");
    return Response.json({ messages: [...mailbox].filter(([, m]) => wanted.every((l) => m.labels.includes(l))).map(([id]) => ({ id })) });
  }
  const m = mailbox.get(id)!;
  if (verb === "attachments") return Response.json({ data: b64("file " + extra) });
  if (verb === "trash") m.labels = ["TRASH"];
  if (verb === "modify") m.labels = [...m.labels.filter((l) => !body.removeLabelIds.includes(l)), ...body.addLabelIds];
  return Response.json({
    id, threadId: "t1", labelIds: m.labels, snippet: "Hello there", internalDate: "1750000000000", sizeEstimate: 900,
    payload: {
      mimeType: "multipart/mixed",
      headers: [
        { name: "From", value: "Ann <ann@example.com>" }, { name: "To", value: "me@gmail.com" },
        { name: "Subject", value: "Question" }, { name: "Message-ID", value: "<q1@example.com>" },
      ],
      parts: [
        { mimeType: "text/html", body: { data: b64("<style>x{}</style><p>Hello <b>there</b></p><script>alert(1)</script>") } },
        { mimeType: "text/plain", filename: "note.txt", body: { attachmentId: "a1", size: 7 } },
      ],
    },
  });
}

globalThis.fetch = (async (input: any, init?: any) => {
  const url = String(input);
  if (url.startsWith("https://oauth2.googleapis.com/")) {
    const p = new URLSearchParams(init.body);
    if (p.get("grant_type") === "refresh_token") return Response.json({ access_token: "a" });
    const id = b64(JSON.stringify({ email: "me@gmail.com" }));
    return Response.json({ scope: "email https://www.googleapis.com/auth/gmail.modify", id_token: `x.${id}.y`, refresh_token: "r" });
  }
  if (url.startsWith("https://gmail.googleapis.com/")) {
    const u = new URL(url);
    return gmail(init?.method ?? "GET", u.pathname.split("/users/me/")[1], u.searchParams, init?.body && JSON.parse(init.body));
  }
  return real(input, init);
}) as typeof fetch;

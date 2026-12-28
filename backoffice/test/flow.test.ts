import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.ts";
import { db, migrate } from "../src/db.ts";
import { sendNext } from "../src/queue.ts";
import { drafts, mailbox, outbox } from "./fake-google.ts";

test("sign in, connect an account, send, respect the stop list", async () => {
  await db.query("drop table if exists messages, accounts, settings, stop_list, docs, batch_files");
  await migrate();
  const server = app().listen(0);
  const base = `http://localhost:${(server.address() as any).port}`;
  let cookie = "";
  const post = (path: string, data: Record<string, string>) =>
    fetch(base + path, { method: "POST", redirect: "manual", headers: { cookie }, body: new URLSearchParams(data) });
  const api = (path: string, password: string, body?: unknown) =>
    fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: { "x-send-password": password, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });

  assert.equal((await post("/settings/google", { client_id: "x" })).status, 401);
  cookie = (await post("/login", { password: process.env.ADMIN_PASSWORD! })).headers.get("set-cookie")!.split(";")[0];
  await post("/settings/google", { client_id: "id", client_secret: "secret" });
  await post("/settings/sending", { send_password: "front", gap_seconds: "1", footer: "reply stop" });
  const start = await fetch(`${base}/oauth/start`, { redirect: "manual", headers: { cookie } });
  const state = new URL(start.headers.get("location")!).searchParams.get("state")!;
  await fetch(`${base}/oauth/callback?code=c&state=${state}`, { redirect: "manual", headers: { cookie } });
  await post("/stop/add", { email: "no@example.com" });

  assert.equal((await api("/api/accounts", "wrong")).status, 401);
  assert.equal(((await (await api("/api/accounts", "front")).json()) as any[])[0].email, "me@gmail.com");
  assert.equal((await api("/api/send", "front", { to: "bad", subject: "s", body: "b" })).status, 400);

  const sent: any = await (await api("/api/send", "front", {
    to: "a@example.com, b@example.com\nno@example.com", subject: "Hi\r\nBcc: x@evil.com", body: "Hello",
  })).json();
  assert.equal(sent.queued, 2);
  assert.deepEqual(sent.skipped, ["no@example.com"]);
  while (await sendNext());
  assert.equal(outbox.length, 2);
  assert.ok(!/^Bcc:/m.test(outbox[0]));
  const rows: any = await (await api(`/api/status?batch=${sent.batch}`, "front")).json();
  assert.deepEqual(rows.map((r: any) => r.status), ["sent", "sent"]);

  // A picked file goes out with a queued message and with a direct one.
  const files = [{ name: "blank.pdf", type: "application/pdf", data: Buffer.from("%PDF-1.4").toString("base64") }];
  await api("/api/send", "front", { to: "c@example.com", subject: "File", body: "See file", files });
  while (await sendNext());
  assert.match(outbox[2], /filename="blank.pdf"/);
  outbox.pop();

  // Reading the mailbox.
  const get = async (path: string) => (await api(path, "front")).json() as Promise<any>;
  const inbox = await get("/api/mail?folder=inbox");
  assert.deepEqual(inbox.errors, []);
  const first = inbox.messages[0];
  assert.equal(first.subject, "Question");
  assert.equal(first.unread, true);
  const full = await get(`/api/message?account=${first.accountId}&id=m1`);
  assert.equal(full.body, "Hello there");
  assert.equal(full.attachments[0].name, "note.txt");

  // Actions, tags.
  const act = (action: string, tag?: string) =>
    api("/api/action", "front", { action, tag, messages: [{ accountId: first.accountId, id: "m1" }] });
  await act("read"); await act("flag"); await act("tag", "Client"); await act("archive");
  assert.deepEqual(mailbox.get("m1")!.labels.sort(), ["L1", "STARRED"]);
  assert.deepEqual(await get("/api/tags"), ["Client"]);
  assert.deepEqual((await get(`/api/message?account=${first.accountId}&id=m1`)).tags, ["Client"]);
  await act("trash");
  assert.deepEqual(mailbox.get("m1")!.labels, ["TRASH"]);
  assert.equal((await act("nonsense")).status, 400);

  // Reply and forward keep the thread and the attachment; no sales footer is added.
  const write = (extra: object) =>
    api("/api/write", "front", { accountId: first.accountId, to: "ann@example.com", subject: "Re: Question", body: "Yes", ...extra });
  assert.equal((await write({ threadId: "t1", inReplyTo: "<q1@example.com>", forwardOf: "m1" })).status, 200);
  assert.match(outbox[2], /In-Reply-To: <q1@example.com>/);
  assert.match(outbox[2], /filename="note.txt"/);
  assert.ok(!outbox[2].includes(Buffer.from("reply stop").toString("base64")));
  await write({ draft: true });
  assert.equal(drafts.length, 1);
  await write({ draftId: "dm0" });
  assert.equal(drafts.length, 0);

  // Saved data and password change.
  assert.equal((await get("/api/data/tasks")).value, null);
  await fetch(`${base}/api/data/tasks`, {
    method: "PUT", headers: { "x-send-password": "front", "content-type": "application/json" },
    body: JSON.stringify({ value: [{ id: "1" }] }),
  });
  assert.deepEqual((await get("/api/data/tasks")).value, [{ id: "1" }]);
  assert.equal((await api("/api/password", "front", { next: "no" })).status, 400);
  assert.equal((await api("/api/password", "front", { next: "front-two" })).status, 200);
  assert.equal((await api("/api/accounts", "front")).status, 401);

  // Without a password the back office is open, but the mail API stays shut.
  delete process.env.ADMIN_PASSWORD;
  cookie = "";
  assert.equal((await api("/api/mail", "front-two")).status, 403);
  assert.match(await (await fetch(base)).text(), /Client secret/);

  server.close();
  await db.end();
});

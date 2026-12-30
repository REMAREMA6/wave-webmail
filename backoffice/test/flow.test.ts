import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.ts";
import { db, migrate } from "../src/db.ts";
import { sendNext } from "../src/queue.ts";
import { drafts, mailbox, outbox } from "./fake-google.ts";

test("sign up, connect Gmail, send, keep people apart", async () => {
  await db.query("drop table if exists user_docs, messages, accounts, users, settings, stop_list, docs, batch_files cascade");
  await migrate();
  // Data from before there were accounts, including the old 20-second wait.
  await db.query("insert into docs values ('tasks', '[{\"id\":\"old\"}]')");
  await db.query("insert into settings values ('gap_seconds', '20')");
  await db.query("delete from settings where key = 'gap_moved'");
  await migrate();
  assert.equal((await db.query("select value from settings where key = 'gap_seconds'")).rows[0].value, "5");
  const server = app().listen(0);
  const base = `http://localhost:${(server.address() as any).port}`;
  let cookie = "";
  const post = (path: string, data: Record<string, string>) =>
    fetch(base + path, { method: "POST", redirect: "manual", headers: { cookie }, body: new URLSearchParams(data) });
  const api = (path: string, token: string, body?: unknown) =>
    fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: { "x-session": token, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });

  assert.equal((await post("/settings/google", { client_id: "x" })).status, 401);
  cookie = (await post("/login", { password: process.env.ADMIN_PASSWORD! })).headers.get("set-cookie")!.split(";")[0];
  await post("/settings/google", { client_id: "id", client_secret: "secret" });
  await post("/settings/sending", { gap_seconds: "1", footer: "reply stop" });
  await post("/stop/add", { email: "no@example.com" });

  const account = async (path: string, email: string, password: string) =>
    api(`/api/${path}`, "", { username: email, password });
  assert.equal((await account("signup", "one.person", "short")).status, 400);
  const front: string = ((await (await account("signup", "One.person", "first-pass-1")).json()) as any).token;
  assert.equal((await account("signup", "one.person", "first-pass-1")).status, 400);
  assert.equal((await account("login", "one.person", "wrong-pass-1")).status, 401);
  assert.equal((await account("login", "one.person", "first-pass-1")).status, 200);
  assert.equal((await api("/api/accounts", "junk")).status, 401);

  const connect = async (token: string) => {
    const { url }: any = await (await api("/api/gmail/connect", token, {})).json();
    const state = new URL(url).searchParams.get("state")!;
    const asked = await (await fetch(`${base}/oauth/callback?code=c&state=${state}`)).text();
    const pending = /name="pending" value="([^"]+)"/.exec(asked)![1];
    return fetch(`${base}/oauth/confirm`, { method: "POST", body: new URLSearchParams({ pending }) });
  };
  assert.equal((await connect(front)).status, 200);
  assert.equal((await fetch(`${base}/oauth/callback?code=c&state=1.2.3.1`)).status, 400);
  assert.equal(((await (await api("/api/accounts", front)).json()) as any[])[0].email, "me@gmail.com");
  // The first account takes over the old data.
  assert.deepEqual(((await (await api("/api/data/tasks", front)).json()) as any).value, [{ id: "old" }]);

  // A second person sees none of it and cannot touch it.
  const two: string = ((await (await account("signup", "two.person", "second-pass-2")).json()) as any).token;
  const other = async (path: string, body?: unknown) => (await api(path, two, body)).json() as Promise<any>;
  assert.deepEqual(await other("/api/accounts"), []);
  assert.deepEqual((await other("/api/data/tasks")).value, []);
  assert.deepEqual((await other("/api/mail?folder=inbox")).messages, []);
  const mine: any = (await (await api("/api/accounts", front)).json() as any[])[0].id;
  assert.notEqual((await api(`/api/message?account=${mine}&id=m1`, two)).status, 200);
  assert.notEqual((await api("/api/message?id=m1", two)).status, 200);
  assert.equal((await api("/api/send", two, { from: mine, to: "a@example.com", subject: "s", body: "b" })).status, 400);
  assert.notEqual((await api("/api/write", two, { accountId: mine, to: "a@example.com", subject: "s", body: "b" })).status, 200);
  await other("/api/gmail/remove", { id: mine });
  assert.equal(((await (await api("/api/accounts", front)).json()) as any[]).length, 1);
  assert.equal((await connect(two)).status, 409);

  assert.equal((await api("/api/send", front, { to: "bad", subject: "s", body: "b" })).status, 400);

  const sent: any = await (await api("/api/send", front, {
    to: "a@example.com, b@example.com\nno@example.com", subject: "Hi\r\nBcc: x@evil.com", body: "Hello",
  })).json();
  assert.equal(sent.queued, 2);
  assert.deepEqual(sent.skipped, ["no@example.com"]);
  const drain = async () => {
    await db.query("update messages set tried_at = null");
    while (await sendNext()) await db.query("update messages set tried_at = null");
  };
  await drain();
  assert.equal(outbox.length, 2);
  assert.ok(!/^Bcc:/m.test(outbox[0]));
  const rows: any = await (await api(`/api/status?batch=${sent.batch}`, front)).json();
  assert.deepEqual(rows.map((r: any) => r.status), ["sent", "sent"]);

  // A picked file goes out with a queued message and with a direct one.
  const files = [{ name: "blank.pdf", type: "application/pdf", data: Buffer.from("%PDF-1.4").toString("base64") }];
  await api("/api/send", front, { to: "c@example.com", subject: "File", body: "See file", files });
  await drain();
  assert.match(outbox[2], /filename="blank.pdf"/);
  outbox.pop();

  // Reading the mailbox.
  const get = async (path: string) => (await api(path, front)).json() as Promise<any>;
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
    api("/api/action", front, { action, tag, messages: [{ accountId: first.accountId, id: "m1" }] });
  await act("read"); await act("flag"); await act("tag", "Client"); await act("archive");
  assert.deepEqual(mailbox.get("m1")!.labels.sort(), ["L1", "STARRED"]);
  assert.deepEqual(await get("/api/tags"), ["Client"]);
  assert.deepEqual((await get(`/api/message?account=${first.accountId}&id=m1`)).tags, ["Client"]);
  await act("trash");
  assert.deepEqual(mailbox.get("m1")!.labels, ["TRASH"]);
  assert.equal((await act("nonsense")).status, 400);

  // Reply and forward keep the thread and the attachment; no sales footer is added.
  const write = (extra: object) =>
    api("/api/write", front, { accountId: first.accountId, to: "ann@example.com", subject: "Re: Question", body: "Yes", ...extra });
  assert.equal((await write({ threadId: "t1", inReplyTo: "<q1@example.com>", forwardOf: "m1" })).status, 200);
  assert.match(outbox[2], /In-Reply-To: <q1@example.com>/);
  assert.match(outbox[2], /filename="note.txt"/);
  assert.ok(!outbox[2].includes(Buffer.from("reply stop").toString("base64")));
  await write({ draft: true });
  assert.equal(drafts.length, 1);
  await write({ draftId: "dm0" });
  assert.equal(drafts.length, 0);

  // Saved data and password change.
  assert.equal((await get("/api/data/events")).value, null);
  await fetch(`${base}/api/data/tasks`, {
    method: "PUT", headers: { "x-session": front, "content-type": "application/json" },
    body: JSON.stringify({ value: [{ id: "1" }] }),
  });
  assert.deepEqual((await get("/api/data/tasks")).value, [{ id: "1" }]);
  // The wait holds back the same person only.
  await db.query("update settings set value = '60' where key = 'gap_seconds'");
  await db.query("update messages set tried_at = null");
  await api("/api/send", front, { to: "d@example.com, e@example.com", subject: "Gap", body: "b" });
  assert.equal(await sendNext(), true);
  assert.equal(await sendNext(), false);

  const changed = await api("/api/password", front, { current: "first-pass-1", next: "first-pass-2" });
  assert.equal(changed.status, 200);
  assert.equal((await api("/api/accounts", front)).status, 401);
  const fresh: string = ((await changed.json()) as any).token;
  assert.equal((await api("/api/accounts", fresh)).status, 200);

  // Recovery link: made in the back office, works once, only for its own username.
  assert.equal((await account("signup", "a@b.co", "password-99")).status, 400);
  const make = async () => {
    const page = await (await post("/users/recovery", { id: "1" })).text();
    return /#recover=([\w-]+)/.exec(page)![1];
  };
  const recoverAs = (username: string, token: string, password: string) =>
    api("/api/recover", "", { username, token, password });
  const older = await make();
  const link = await make();
  assert.equal((await recoverAs("one.person", older, "third-pass-3")).status, 400);
  assert.equal((await recoverAs("two.person", link, "third-pass-3")).status, 400);
  assert.equal((await recoverAs("one.person", link, "short")).status, 400);
  const recovered = await recoverAs("One.person", link, "third-pass-3");
  assert.equal(recovered.status, 200);
  assert.equal((await recoverAs("one.person", link, "fourth-pass-4")).status, 400);
  assert.equal((await api("/api/accounts", fresh)).status, 401);
  const again: string = ((await recovered.json()) as any).token;
  assert.equal((await api("/api/accounts", again)).status, 200);
  assert.equal((await account("login", "one.person", "third-pass-3")).status, 200);
  const late = await make();
  await db.query("update users set recovery_until = now() - interval '1 second'");
  assert.equal((await recoverAs("one.person", late, "fourth-pass-4")).status, 400);

  // Sign-up closes after five people.
  for (const n of [3, 4, 5]) assert.equal((await account("signup", `p${n}.person`, "password-99")).status, 200);
  assert.equal((await account("signup", "p6.person", "password-99")).status, 400);

  // Without a password the back office is open, but the mail API stays shut.
  delete process.env.ADMIN_PASSWORD;
  cookie = "";
  assert.equal((await api("/api/mail", again)).status, 403);
  assert.match(await (await fetch(base)).text(), /Client secret/);

  server.close();
  await db.end();
});

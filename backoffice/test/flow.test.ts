import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.ts";
import { db, migrate } from "../src/db.ts";
import { sendNext } from "../src/queue.ts";
import { outbox } from "./fake-google.ts";

test("sign in, connect an account, send, respect the stop list", async () => {
  await db.query("drop table if exists messages, accounts, settings, stop_list");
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

  // Without any password, both sites are open.
  delete process.env.ADMIN_PASSWORD;
  await db.query("delete from settings where key = 'send_password'");
  cookie = "";
  assert.equal((await api("/api/accounts", "")).status, 200);
  assert.match(await (await fetch(base)).text(), /Client secret/);

  server.close();
  await db.end();
});

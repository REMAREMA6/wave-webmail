import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import { db, getSettings, setSetting } from "./db.ts";
import { decrypt, encrypt, same, sign } from "./crypto.ts";
import { authUrl, exchangeCode, GoogleError } from "./google.ts";
import * as mail from "./gmail.ts";
import { BadRequest, DEFAULT_FOOTER, DEFAULT_GAP, enqueue } from "./queue.ts";
import { changePassword, findUser, passwordMatches, recover, recoveryToken, session, signUp, userFromSession } from "./users.ts";
import { confirmPage, esc, home, loginPage, page, recoveryPage } from "./pages.ts";

const WEEK = 7 * 24 * 3600;

async function readBody(req: IncomingMessage, limit = 200_000) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new BadRequest("Too large.");
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString("utf8");
}

const cookie = (req: IncomingMessage, name: string) =>
  req.headers.cookie?.split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1) ?? "";

/** A value that carries its own expiry and signature. */
const stamp = (kind: string, seconds: number) => {
  const v = `${Date.now() + seconds * 1000}.${randomBytes(9).toString("base64url")}`;
  return `${v}.${sign(`${kind}.${v}`)}`;
};
const valid = (kind: string, token: string) => {
  const [exp, nonce, mac] = token.split(".");
  return !!mac && Number(exp) > Date.now() && same(mac, sign(`${kind}.${exp}.${nonce}`));
};

function baseUrl(req: IncomingMessage) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, "");
  if (process.env.RENDER_EXTERNAL_URL) return process.env.RENDER_EXTERNAL_URL;
  return `http://${req.headers.host}`;
}

const html = (res: ServerResponse, body: string, status = 200) =>
  res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(body);
const json = (res: ServerResponse, body: unknown, status = 200) =>
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
const go = (res: ServerResponse, notice = "", extra: Record<string, string> = {}) =>
  res.writeHead(303, { location: notice ? `/?notice=${encodeURIComponent(notice)}` : "/", ...extra }).end();

/** Recent wrong passwords per username, to slow down guessing. */
const failures = new Map<string, number[]>();

async function body(req: IncomingMessage, limit: number) {
  // A JSON content type cannot be sent cross-site without permission, so this also blocks forged requests.
  if (!String(req.headers["content-type"]).includes("application/json")) throw new BadRequest("Send JSON.");
  return JSON.parse(await readBody(req, limit));
}

/** The front site's API. Each person signs in with their own username and password. */
async function api(req: IncomingMessage, res: ServerResponse, path: string, url: URL) {
  // The API reads and sends real mail, so it stays shut until the back office is protected.
  if (!process.env.ADMIN_PASSWORD) return json(res, { error: "Add ADMIN_PASSWORD on the server first." }, 403);

  if (req.method === "POST" && ["/api/signup", "/api/login", "/api/recover"].includes(path)) {
    const data = await body(req, 2_000);
    const username = String(data.username ?? "").trim().toLowerCase();
    const password = String(data.password ?? "");
    if (path !== "/api/login") {
      const user = path === "/api/signup"
        ? await signUp(username, password)
        : await recover(username, String(data.token ?? ""), password);
      failures.delete(username);
      return json(res, { token: session(user), username: user.email });
    }
    const recent = (failures.get(username) ?? []).filter((t) => Date.now() - t < 10 * 60_000);
    if (recent.length >= 10) return json(res, { error: "Too many wrong passwords. Wait ten minutes." }, 429);
    const { rows: [user] } = await db.query("select id, email, password from users where email = $1", [username]);
    if (!user || !passwordMatches(password, user.password)) {
      if (failures.size > 1000) failures.clear();
      failures.set(username, [...recent, Date.now()]);
      await new Promise((r) => setTimeout(r, 500));
      return json(res, { error: "Wrong username or password." }, 401);
    }
    failures.delete(username);
    return json(res, { token: session(user), username: user.email });
  }

  const user = await userFromSession(String(req.headers["x-session"] ?? ""));
  if (!user) return json(res, { error: "Sign in again." }, 401);
  const uid = user.id;
  const get = req.method === "GET";
  const q = (k: string) => url.searchParams.get(k) || undefined;
  const num = (v: unknown) => (v ? Number(v) : undefined);
  let data: any = {};
  if (!get) data = await body(req, 6_000_000);
  const route = `${req.method} ${path}`;

  switch (route) {
    case "GET /api/me": return json(res, { username: user.email });
    case "GET /api/accounts": {
      const { rows } = await db.query(
        "select id, email from accounts where user_id = $1 and status = 'ok' order by email", [uid]);
      return json(res, rows);
    }
    case "GET /api/gmail": {
      // Every connection, including ones that need signing in to Google again.
      const { rows } = await db.query("select id, email, status from accounts where user_id = $1 order by email", [uid]);
      return json(res, rows);
    }
    case "POST /api/gmail/connect": {
      const s = await getSettings();
      if (!s.client_id || !s.client_secret) throw new BadRequest("The Google sign-in is not set up in the back office yet.");
      return json(res, { url: authUrl(s.client_id, `${baseUrl(req)}/oauth/callback`, stamp(`oauth${uid}`, 600) + `.${uid}`) });
    }
    case "POST /api/gmail/remove": await removeAccount(Number(data.id), uid); return json(res, {});
    case "POST /api/send": return json(res, await enqueue(uid, data));
    case "GET /api/status": {
      const { rows } = await db.query(
        "select recipient, status, error from messages where batch = $1 and user_id = $2 order by id", [q("batch") ?? "", uid]);
      return json(res, rows);
    }
    case "GET /api/mail":
      return json(res, await mail.list(uid, {
        folder: q("folder") ?? "inbox", accountId: num(q("account")), q: q("q"), tag: q("tag"),
        limit: Math.min(num(q("limit")) ?? 25, 100),
      }));
    case "GET /api/message": return json(res, await mail.read(uid, Number(q("account")), q("id") ?? ""));
    case "GET /api/attachment": {
      const file = await mail.attachment(uid, Number(q("account")), q("id") ?? "", q("attachment") ?? "");
      return res.writeHead(200, { "content-type": "application/octet-stream", "cache-control": "no-store" }).end(file);
    }
    case "POST /api/action":
      for (const m of data.messages ?? []) await mail.act(uid, Number(m.accountId), String(m.id), data.action, data.tag);
      return json(res, {});
    case "GET /api/counts": return json(res, await mail.counts(uid, num(q("account"))));
    case "GET /api/tags": return json(res, await mail.tags(uid));
    case "POST /api/tags": await mail.createTag(uid, String(data.name ?? "").trim()); return json(res, {});
    case "POST /api/write":
      if (!data.draft && !String(data.to ?? "").includes("@")) throw new BadRequest("Add a recipient.");
      await mail.write(uid, { ...data, to: String(data.to ?? ""), subject: String(data.subject ?? ""), body: String(data.body ?? "") });
      return json(res, {});
    case "POST /api/discard": await mail.discard(uid, Number(data.accountId), String(data.id)); return json(res, {});
    case "POST /api/password":
      return json(res, { token: await changePassword(user, String(data.current ?? ""), String(data.next ?? "")) });
  }

  // Contacts, calendar, tasks and preferences: one saved document each.
  const doc = /^\/api\/data\/(contacts|events|tasks|prefs|templates)$/.exec(path)?.[1];
  if (doc && get) {
    const { rows } = await db.query("select value from user_docs where user_id = $1 and key = $2", [uid, doc]);
    return json(res, { value: rows[0]?.value ?? null });
  }
  if (doc && req.method === "PUT") {
    await db.query(
      "insert into user_docs (user_id, key, value) values ($1, $2, $3) on conflict (user_id, key) do update set value = $3",
      [uid, doc, JSON.stringify(data.value)]);
    return json(res, {});
  }
  return json(res, { error: "Not found." }, 404);
}

/** Removes a Gmail connection. With a user id, only that person's own. */
async function removeAccount(id: number, userId?: number) {
  const { rowCount } = await db.query(
    "select 1 from accounts where id = $1 and ($2::int is null or user_id = $2)", [id, userId ?? null]);
  if (!rowCount) return;
  // Messages pinned to this account can no longer be sent.
  await db.query(
    "update messages set status = 'cancelled', error = 'Account removed' where account_id = $1 and pinned and status = 'queued'",
    [id]);
  await db.query("delete from accounts where id = $1", [id]);
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://x");
  const path = url.pathname.replace(/(.)\/$/, "$1");
  if (path === "/healthz") return res.writeHead(200).end("ok");
  if (path.startsWith("/api/")) return api(req, res, path, url);

  const secure = baseUrl(req).startsWith("https:") ? "; Secure" : "";
  const form = req.method === "POST" ? new URLSearchParams(await readBody(req)) : new URLSearchParams();

  // Google sends people back here after they allow Gmail access. No back office sign-in:
  // the signed state says which person started it.
  if (path === "/oauth/callback" && req.method === "GET") {
    const state = url.searchParams.get("state") ?? "";
    const [exp, nonce, mac, uid] = state.split(".");
    const user = valid(`oauth${uid}`, `${exp}.${nonce}.${mac}`) ? await findUser(Number(uid)) : undefined;
    if (!user) return html(res, page("That sign-in expired", "<p>Go back to your mail and add the account again.</p>"), 400);
    if (url.searchParams.has("error")) return html(res, page("Gmail was not connected", "<p>Go back to your mail to try again.</p>"));
    try {
      const s = await getSettings();
      const a = await exchangeCode(url.searchParams.get("code") ?? "", s.client_id, decrypt(s.client_secret), `${baseUrl(req)}/oauth/callback`);
      // Ask before saving, so a link sent by someone else cannot quietly take over a mailbox.
      const pending = encrypt(JSON.stringify({ uid: user.id, email: a.email, token: a.refreshToken, until: Date.now() + 600_000 }));
      return html(res, confirmPage(a.email, user.email, pending));
    } catch (e) {
      return html(res, page("Gmail was not connected", `<p>${esc((e as Error).message)}</p>`), 400);
    }
  }
  if (path === "/oauth/confirm" && req.method === "POST") {
    let p: { uid: number; email: string; token: string; until: number };
    try {
      p = JSON.parse(decrypt(form.get("pending") ?? ""));
    } catch {
      return html(res, page("That sign-in expired", "<p>Go back to your mail and add the account again.</p>"), 400);
    }
    if (p.until < Date.now() || !(await findUser(p.uid))) {
      return html(res, page("That sign-in expired", "<p>Go back to your mail and add the account again.</p>"), 400);
    }
    const saved = await db.query(
      `insert into accounts (email, token, user_id) values ($1, $2, $3)
       on conflict (email) do update set token = $2, status = 'ok', resting_until = null, user_id = $3
       where accounts.user_id is null or accounts.user_id = $3`,
      [p.email, encrypt(p.token), p.uid]);
    if (!saved.rowCount) {
      return html(res, page("Gmail was not connected", `<p>${esc(p.email)} is already connected to someone else.</p>`), 409);
    }
    return html(res, page("Gmail connected", `<p>${esc(p.email)} is connected. Close this tab and go back to your mail.</p>`));
  }

  if (path === "/login" && req.method === "POST") {
    if (!same(form.get("password") ?? "", process.env.ADMIN_PASSWORD ?? "")) {
      await new Promise((r) => setTimeout(r, 1000));
      return html(res, loginPage("Wrong password."), 401);
    }
    return go(res, "", { "set-cookie": `admin=${stamp("admin", WEEK)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${WEEK}${secure}` });
  }
  if (process.env.ADMIN_PASSWORD && !valid("admin", cookie(req, "admin"))) return html(res, loginPage(), path === "/" ? 200 : 401);

  const s = await getSettings();
  const redirectUri = `${baseUrl(req)}/oauth/callback`;

  if (req.method === "GET" && path === "/") {
    const [users, accounts, messages, counts, stopped] = await Promise.all([
      db.query("select id, email from users order by id"),
      db.query(`select a.id, a.email, a.status, coalesce(a.resting_until > now(), false) as resting, u.email as owner
                from accounts a left join users u on u.id = a.user_id order by a.email`),
      db.query("select recipient, subject, status, error from messages order by id desc limit 30"),
      db.query("select status, count(*)::int as n from messages group by status order by status"),
      db.query("select email from stop_list order by email"),
    ]);
    return html(res, home({
      redirectUri, settings: s, footer: s.footer ?? DEFAULT_FOOTER, users: users.rows, accounts: accounts.rows,
      messages: messages.rows, counts: counts.rows, stopped: stopped.rows.map((r) => r.email),
      notice: url.searchParams.get("notice") ?? "",
    }));
  }
  if (req.method !== "POST") return html(res, page("Not found", ""), 404);
  // Browsers send Origin on cross-site form posts; refuse them.
  if (req.headers.origin && req.headers.origin !== new URL(baseUrl(req)).origin) {
    return html(res, page("Refused", ""), 403);
  }
  const field = (k: string) => (form.get(k) ?? "").trim();
  switch (path) {
    case "/settings/google":
      await setSetting("client_id", field("client_id"));
      if (field("client_secret")) await setSetting("client_secret", encrypt(field("client_secret")));
      return go(res, "Saved.");
    case "/settings/sending":
      await setSetting("gap_seconds", String(Math.max(Number(field("gap_seconds")) || DEFAULT_GAP, 1)));
      await setSetting("footer", field("footer"));
      return go(res, "Saved.");
    case "/accounts/remove":
      await removeAccount(Number(field("id")));
      return go(res, "Account removed.");
    case "/users/remove":
      // Their Gmail connections, emails and saved data go with them.
      await db.query("delete from users where id = $1", [field("id")]);
      return go(res, "Person removed.");
    case "/users/recovery": {
      const made = await recoveryToken(Number(field("id")));
      if (!made) return go(res, "That person no longer exists.");
      const site = (process.env.FRONT_URL || "https://larkfield-mail.pages.dev").replace(/\/$/, "");
      // After the #, so the token never reaches a server log.
      return html(res, recoveryPage(made.username, `${site}/#recover=${made.token}`));
    }
    case "/stop/add":
      await db.query("insert into stop_list values ($1) on conflict do nothing", [field("email").toLowerCase()]);
      return go(res, "Added.");
    case "/stop/remove":
      await db.query("delete from stop_list where email = $1", [field("email")]);
      return go(res, "Removed.");
    case "/queue/cancel":
      await db.query("update messages set status = 'cancelled' where status = 'queued'");
      return go(res, "Cancelled.");
    case "/logout":
      return go(res, "", { "set-cookie": "admin=; Path=/; Max-Age=0" });
    default:
      return html(res, page("Not found", ""), 404);
  }
}

export const app = () =>
  createServer((req, res) => {
    handle(req, res).catch((e) => {
      const bad = e instanceof BadRequest || e instanceof SyntaxError || e instanceof mail.NotFound;
      const google = e instanceof GoogleError;
      if (!bad) console.error(e);
      const message = bad || google ? e.message : "Something went wrong on the server.";
      if (!res.headersSent) json(res, { error: message }, bad ? 400 : google ? 502 : 500);
    });
  });


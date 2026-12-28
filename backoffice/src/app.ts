import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import { db, getSettings, setSetting } from "./db.ts";
import { decrypt, encrypt, same, sign } from "./crypto.ts";
import { authUrl, exchangeCode, GoogleError } from "./google.ts";
import * as mail from "./gmail.ts";
import { BadRequest, DEFAULT_FOOTER, enqueue } from "./queue.ts";
import { home, loginPage, page } from "./pages.ts";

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

/** The front site's API. It is guarded by the send password, not the admin cookie. */
const failures: number[] = [];

async function api(req: IncomingMessage, res: ServerResponse, path: string, url: URL) {
  const saved = (await getSettings()).send_password;
  // The API reads and sends real mail, so it stays shut until both passwords exist.
  if (!process.env.ADMIN_PASSWORD) return json(res, { error: "Add ADMIN_PASSWORD on the server first." }, 403);
  if (!saved) return json(res, { error: "Save a front site password in the back office first (under Sending)." }, 403);
  if (failures.length >= 20 && Date.now() - failures[0] < 10 * 60_000) {
    return json(res, { error: "Too many wrong passwords. Wait ten minutes." }, 429);
  }
  if (!same(String(req.headers["x-send-password"] ?? ""), decrypt(saved))) {
    failures.push(Date.now());
    if (failures.length > 20) failures.shift();
    await new Promise((r) => setTimeout(r, 500));
    return json(res, { error: "Wrong password." }, 401);
  }
  const get = req.method === "GET";
  const q = (k: string) => url.searchParams.get(k) || undefined;
  const num = (v: unknown) => (v ? Number(v) : undefined);
  let data: any = {};
  if (!get) {
    // A JSON content type cannot be sent cross-site without permission, so this also blocks forged requests.
    if (!String(req.headers["content-type"]).includes("application/json")) throw new BadRequest("Send JSON.");
    data = JSON.parse(await readBody(req, 6_000_000));
  }
  const route = `${req.method} ${path}`;

  switch (route) {
    case "GET /api/accounts": {
      const { rows } = await db.query("select id, email from accounts where status = 'ok' order by email");
      return json(res, rows);
    }
    case "POST /api/send": return json(res, await enqueue(data));
    case "GET /api/status": {
      const { rows } = await db.query(
        "select recipient, status, error from messages where batch = $1 order by id", [q("batch") ?? ""]);
      return json(res, rows);
    }
    case "GET /api/mail":
      return json(res, await mail.list({
        folder: q("folder") ?? "inbox", accountId: num(q("account")), q: q("q"), tag: q("tag"),
        limit: Math.min(num(q("limit")) ?? 25, 100),
      }));
    case "GET /api/message": return json(res, await mail.read(Number(q("account")), q("id") ?? ""));
    case "GET /api/attachment": {
      const file = await mail.attachment(Number(q("account")), q("id") ?? "", q("attachment") ?? "");
      return res.writeHead(200, { "content-type": "application/octet-stream", "cache-control": "no-store" }).end(file);
    }
    case "POST /api/action":
      for (const m of data.messages ?? []) await mail.act(Number(m.accountId), String(m.id), data.action, data.tag);
      return json(res, {});
    case "GET /api/counts": return json(res, await mail.counts(num(q("account"))));
    case "GET /api/tags": return json(res, await mail.tags());
    case "POST /api/tags": await mail.createTag(String(data.name ?? "").trim()); return json(res, {});
    case "POST /api/write":
      if (!data.draft && !String(data.to ?? "").includes("@")) throw new BadRequest("Add a recipient.");
      await mail.write({ ...data, to: String(data.to ?? ""), subject: String(data.subject ?? ""), body: String(data.body ?? "") });
      return json(res, {});
    case "POST /api/discard": await mail.discard(Number(data.accountId), String(data.id)); return json(res, {});
    case "POST /api/password":
      if (!/^[\x20-\x7e]{6,}$/.test(String(data.next ?? ""))) throw new BadRequest("Use at least 6 letters, numbers or symbols.");
      await setSetting("send_password", encrypt(String(data.next)));
      return json(res, {});
  }

  // Contacts, calendar, tasks and preferences: one saved document each.
  const doc = /^\/api\/data\/(contacts|events|tasks|prefs|templates)$/.exec(path)?.[1];
  if (doc && get) {
    const { rows } = await db.query("select value from docs where key = $1", [doc]);
    return json(res, { value: rows[0]?.value ?? null });
  }
  if (doc && req.method === "PUT") {
    await db.query(
      "insert into docs (key, value) values ($1, $2) on conflict (key) do update set value = $2",
      [doc, JSON.stringify(data.value)]);
    return json(res, {});
  }
  return json(res, { error: "Not found." }, 404);
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://x");
  const path = url.pathname.replace(/(.)\/$/, "$1");
  if (path === "/healthz") return res.writeHead(200).end("ok");
  if (path.startsWith("/api/")) return api(req, res, path, url);

  const secure = baseUrl(req).startsWith("https:") ? "; Secure" : "";
  const form = req.method === "POST" ? new URLSearchParams(await readBody(req)) : new URLSearchParams();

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
    const [accounts, messages, counts, stopped] = await Promise.all([
      db.query("select id, email, status, coalesce(resting_until > now(), false) as resting from accounts order by email"),
      db.query("select recipient, subject, status, error from messages order by id desc limit 30"),
      db.query("select status, count(*)::int as n from messages group by status order by status"),
      db.query("select email from stop_list order by email"),
    ]);
    return html(res, home({
      redirectUri, settings: s, footer: s.footer ?? DEFAULT_FOOTER, accounts: accounts.rows,
      messages: messages.rows, counts: counts.rows, stopped: stopped.rows.map((r) => r.email),
      notice: url.searchParams.get("notice") ?? "",
    }));
  }
  if (req.method === "GET" && path === "/oauth/start") {
    if (!s.client_id) return go(res, "Save the OAuth client first.");
    return res.writeHead(302, { location: authUrl(s.client_id, redirectUri, stamp("oauth", 600)) }).end();
  }
  if (req.method === "GET" && path === "/oauth/callback") {
    if (!valid("oauth", url.searchParams.get("state") ?? "")) return go(res, "That sign-in expired. Try again.");
    if (url.searchParams.has("error")) return go(res, `Google said: ${url.searchParams.get("error")}`);
    try {
      const a = await exchangeCode(url.searchParams.get("code") ?? "", s.client_id, decrypt(s.client_secret), redirectUri);
      await db.query(
        `insert into accounts (email, token) values ($1, $2)
         on conflict (email) do update set token = $2, status = 'ok', resting_until = null`,
        [a.email, encrypt(a.refreshToken)]);
      return go(res, `Connected ${a.email}.`);
    } catch (e) {
      return go(res, `Could not connect: ${(e as Error).message}`);
    }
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
      if (field("send_password")) await setSetting("send_password", encrypt(field("send_password")));
      await setSetting("gap_seconds", String(Math.max(Number(field("gap_seconds")) || 20, 1)));
      await setSetting("footer", field("footer"));
      return go(res, "Saved.");
    case "/accounts/remove":
      // Messages pinned to this account can no longer be sent.
      await db.query(
        "update messages set status = 'cancelled', error = 'Account removed' where account_id = $1 and pinned and status = 'queued'",
        [field("id")]);
      await db.query("delete from accounts where id = $1", [field("id")]);
      return go(res, "Account removed.");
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


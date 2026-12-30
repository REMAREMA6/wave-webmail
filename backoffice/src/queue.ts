import { randomUUID } from "node:crypto";
import { db, getSettings } from "./db.ts";
import { decrypt } from "./crypto.ts";
import { fromHeader, GoogleError, MAX_FILES_BYTES, readFiles, sendMail } from "./google.ts";

const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

/** Default daily cap per account, kept safely under Gmail's own ~500/day limit so we stop ourselves first. */
const DEFAULT_DAILY_CAP = 490;

export class BadRequest extends Error {}

export async function enqueue(
  userId: number,
  input: {
    from?: unknown; to?: unknown; subject?: unknown; body?: unknown;
    name?: unknown; replyToName?: unknown; replyToEmail?: unknown; files?: unknown;
  },
) {
  const name = String(input.name ?? "").trim() || null;
  const replyToEmail = String(input.replyToEmail ?? "").trim();
  const replyTo = replyToEmail ? fromHeader(String(input.replyToName ?? ""), replyToEmail) : null;
  const all = [...new Set(String(input.to ?? "").split(/[\s,;]+/).map((s) => s.toLowerCase()).filter(Boolean))];
  const invalid = all.filter((e) => !EMAIL.test(e));
  if (!all.length) throw new BadRequest("Add at least one recipient.");
  if (invalid.length) throw new BadRequest(`Not an email address: ${invalid.join(", ")}`);
  const subject = String(input.subject ?? "").trim();
  const body = String(input.body ?? "");
  if (!subject || !body.trim()) throw new BadRequest("Add a subject and a message.");
  const files = readFiles(input.files);
  if (files.reduce((n, f) => n + f.data.length, 0) > MAX_FILES_BYTES) throw new BadRequest("Attachments can be 3 MB at most.");
  const from = input.from ? Number(input.from) : null;
  const { rows: accounts } = await db.query(
    "select id from accounts where user_id = $1 and status = 'ok' and ($2::int is null or id = $2)", [userId, from]);
  if (!accounts.length) throw new BadRequest("No working Gmail account. Connect one under Preferences, Accounts.");

  const { rows: stopped } = await db.query("select email from stop_list where email = any($1)", [all]);
  const skipped = stopped.map((r) => r.email);
  const to = all.filter((e) => !skipped.includes(e));
  const batch = randomUUID();
  // The files are kept once for the whole batch, not once per recipient.
  if (files.length) {
    await db.query("insert into batch_files (batch, files) values ($1, $2)",
      [batch, JSON.stringify(files.map((f) => ({ ...f, data: f.data.toString("base64") })))]);
  }
  // One email per recipient, so nobody sees anybody else's address.
  await db.query(
    `insert into messages (batch, account_id, pinned, recipient, subject, body, name, reply_to, user_id)
     select $1, $2, $3, r, $4, $5, $7, $8, $9 from unnest($6::text[]) as r`,
    [batch, from, from !== null, subject, body, to, name, replyTo, userId],
  );
  return { batch, queued: to.length, skipped };
}

/** Sends at most one queued message. Returns false when there was nothing to do. */
export async function sendNext(): Promise<boolean> {
  const s = await getSettings();
  const dailyCap = Number(s.daily_cap ?? DEFAULT_DAILY_CAP);
  const gap = Math.max(Number(s.gap_seconds ?? DEFAULT_GAP), 1);
  // Least-recently-used working account, still under its own daily cap, takes the next unpinned message.
  // The cap stops us before Gmail does: an account that's sent `dailyCap` in the last 24h sits out
  // until that window rolls past, so we never actually hit Gmail's own throttle.
  const { rows: [job] } = await db.query(`
    update messages m set status = 'sending', account_id = pick.account, tried_at = now()
    from (
      select q.id, a.id as account
      from messages q
      join accounts a on a.status = 'ok'
        and a.user_id = q.user_id
        and (a.resting_until is null or a.resting_until < now())
        and (not q.pinned or a.id = q.account_id)
        and (
          select count(*) from messages s2
          where s2.account_id = a.id and s2.status = 'sent' and s2.sent_at > now() - interval '24 hours'
        ) < $1
      where q.status = 'queued'
        -- The wait is per person, so one person's long list does not hold up anyone else.
        and not exists (
          select 1 from messages w
          where w.user_id = q.user_id and w.tried_at > now() - make_interval(secs => $2)
        )
      order by q.id,
        (select max(sent_at) from messages x where x.account_id = a.id) nulls first, a.id
      limit 1
    ) pick
    where m.id = pick.id and m.status = 'queued'
    returning m.*`,
    [dailyCap, gap],
  );
  if (!job) return false;

  const { rows: [account] } = await db.query("select * from accounts where id = $1", [job.account_id]);
  try {
    const stop = await db.query("select 1 from stop_list where email = $1", [job.recipient]);
    if (stop.rowCount) {
      await db.query("update messages set status = 'skipped', error = 'On the stop list' where id = $1", [job.id]);
      return true;
    }
    const footer = s.footer ?? DEFAULT_FOOTER;
    const saved = await db.query("select files from batch_files where batch = $1", [job.batch]);
    await sendMail(
      { clientId: s.client_id, clientSecret: decrypt(s.client_secret), refreshToken: decrypt(account.token) },
      { from: job.name ? fromHeader(job.name, account.email) : account.email, to: job.recipient, subject: job.subject,
        body: footer ? `${job.body}\n\n${footer}` : job.body, replyTo: job.reply_to ?? undefined,
        attachments: readFiles(saved.rows[0]?.files) },
    );
    await db.query("update messages set status = 'sent', sent_at = now() where id = $1", [job.id]);
  } catch (e) {
    const kind = e instanceof GoogleError ? e.kind : "other";
    const message = e instanceof Error ? e.message : String(e);
    if (kind === "other") {
      await db.query("update messages set status = 'failed', error = $2 where id = $1", [job.id, message]);
    } else {
      // The account is the problem, not the message: put the message back.
      await db.query("update messages set status = 'queued', error = $2 where id = $1", [job.id, message]);
      if (kind === "limit") {
        await db.query("update accounts set resting_until = now() + interval '1 hour' where id = $1", [account.id]);
      } else {
        await db.query("update accounts set status = 'reconnect' where id = $1", [account.id]);
      }
    }
  }
  return true;
}

export const DEFAULT_GAP = 5;

export const DEFAULT_FOOTER = 'If you would rather not hear from me again, reply "stop".';

export async function runWorker() {
  // Anything left mid-send by a restart may or may not have gone out. Never resend it blindly.
  await db.query(
    "update messages set status = 'failed', error = 'Interrupted by a restart: check your Sent folder' where status = 'sending'");
  for (;;) {
    let wait = 1_000;
    try {
      // Straight on to the next person's email; sendNext holds back anyone still waiting.
      if (await sendNext()) wait = 100;
    } catch (e) {
      console.error("worker:", e);
      wait = 10_000;
    }
    await new Promise((r) => setTimeout(r, wait));
  }
}

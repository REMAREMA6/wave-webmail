import { createHash, randomBytes, scryptSync } from "node:crypto";
import { db } from "./db.ts";
import { same, sign } from "./crypto.ts";
import { BadRequest } from "./queue.ts";

const MONTH = 30 * 24 * 3600 * 1000;
const DAY = 24 * 3600 * 1000;
/** This is a private app for a few people, so sign-up closes once they are in. */
const maxUsers = () => Number(process.env.MAX_USERS) || 5;

// The `email` column holds the username. Accounts made with an email address keep signing in with it.
export type User = { id: number; email: string; password: string };

const hash = (password: string, salt = randomBytes(16).toString("base64url")) =>
  `${salt}.${scryptSync(password, salt, 32).toString("base64url")}`;
export const passwordMatches = (password: string, stored: string) => same(hash(password, stored.split(".")[0]), stored);

/** Signed with the stored password, so changing the password signs every other browser out. */
export function session(user: User) {
  const v = `${user.id}.${Date.now() + MONTH}`;
  return `${v}.${sign(`session.${v}.${user.password}`)}`;
}

export async function findUser(id: number): Promise<User | undefined> {
  if (!Number.isInteger(id)) return undefined;
  return (await db.query("select id, email, password from users where id = $1", [id])).rows[0];
}

export async function userFromSession(token: string) {
  const [id, until, mac] = token.split(".");
  if (!mac || !(Number(until) > Date.now())) return undefined;
  const user = await findUser(Number(id));
  return user && same(mac, sign(`session.${id}.${until}.${user.password}`)) ? user : undefined;
}

function checkPassword(password: string) {
  if (password.length < 8 || password.length > 200) throw new BadRequest("Use a password of at least 8 characters.");
}

export async function signUp(username: string, password: string): Promise<User> {
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
    throw new BadRequest("Use a username of 3 to 30 letters, numbers, dots, dashes or underscores.");
  }
  checkPassword(password);
  const client = await db.connect();
  try {
    await client.query("begin");
    // One sign-up at a time, so two cannot both be "first" or both take the last place.
    await client.query("lock table users in exclusive mode");
    const { rows: all } = await client.query("select email from users");
    if (all.some((u) => u.email === username)) throw new BadRequest("That username is taken.");
    if (all.length >= maxUsers()) throw new BadRequest("Sign-up is closed.");
    const { rows: [user] } = await client.query(
      "insert into users (email, password) values ($1, $2) returning id, email, password", [username, hash(password)]);
    if (!all.length) {
      // The first account takes over everything made before there were accounts.
      // The old docs table is copied, not moved, so it stays as a backup.
      await client.query("update accounts set user_id = $1 where user_id is null", [user.id]);
      await client.query("update messages set user_id = $1 where user_id is null", [user.id]);
      await client.query("insert into user_docs select $1, key, value from docs", [user.id]);
    } else {
      // Later accounts start empty instead of with the built-in sample entries.
      await client.query(
        "insert into user_docs select $1, k, '[]'::jsonb from unnest(array['contacts','events','tasks']) as k", [user.id]);
    }
    await client.query("commit");
    return user;
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}

export async function changePassword(user: User, current: string, next: string) {
  if (!passwordMatches(current, user.password)) throw new BadRequest("The current password is wrong.");
  checkPassword(next);
  const password = hash(next);
  await db.query("update users set password = $2, recovery_hash = null where id = $1", [user.id, password]);
  return session({ ...user, password });
}

const digest = (token: string) => createHash("sha256").update(token).digest("base64url");

/** A link that lets one person set a new password once, within a day. A newer link replaces it. */
export async function recoveryToken(id: number) {
  const token = randomBytes(24).toString("base64url");
  const { rows: [user] } = await db.query(
    "update users set recovery_hash = $2, recovery_until = $3 where id = $1 returning email",
    [id, digest(token), new Date(Date.now() + DAY)]);
  return user ? { username: user.email as string, token } : undefined;
}

export async function recover(username: string, token: string, password: string): Promise<User> {
  // Checked first, so a password that is too short does not use up the link.
  checkPassword(password);
  // One statement, so the link cannot be used twice.
  const { rows: [user] } = await db.query(
    `update users set password = $3, recovery_hash = null
     where email = $1 and recovery_hash = $2 and recovery_until > now() returning id, email, password`,
    [username, digest(token), hash(password)]);
  if (!user) throw new BadRequest("This link does not work for that username. It may be used or expired: ask for a new one.");
  return user;
}

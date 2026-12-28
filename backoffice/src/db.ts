import pg from "pg";

export const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
// A dropped idle connection (Neon suspends when unused) must not crash the server.
db.on("error", (e) => console.error("database:", e.message));

export async function migrate() {
  await db.query(`
    create table if not exists settings (key text primary key, value text not null);
    create table if not exists accounts (
      id serial primary key,
      email text unique not null,
      token text not null,
      status text not null default 'ok',
      resting_until timestamptz
    );
    create table if not exists messages (
      id serial primary key,
      batch text not null,
      account_id int references accounts(id) on delete set null,
      pinned boolean not null default false,
      recipient text not null,
      subject text not null,
      body text not null,
      name text,
      reply_to text,
      status text not null default 'queued',
      error text,
      created_at timestamptz not null default now(),
      sent_at timestamptz
    );
    alter table messages add column if not exists name text;
    alter table messages add column if not exists reply_to text;
    create table if not exists batch_files (batch text primary key, files jsonb not null);
    create table if not exists stop_list (email text primary key);
    create table if not exists docs (key text primary key, value jsonb not null);
  `);
}

export async function getSettings(): Promise<Record<string, string>> {
  const { rows } = await db.query("select key, value from settings");
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export async function setSetting(key: string, value: string) {
  await db.query(
    "insert into settings (key, value) values ($1, $2) on conflict (key) do update set value = $2",
    [key, value],
  );
}

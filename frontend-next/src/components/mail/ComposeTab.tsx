"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/lib/icons";

type Account = { id: number; email: string };
type Row = { recipient: string; status: string; error: string | null };

const KEY = "send-password";

async function call<T>(path: string, password: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: { "x-send-password": password, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || data === null) {
    throw new Error(data?.error ?? "The back office is not answering. It may be waking up: try again in a minute.");
  }
  return data as T;
}

export function ComposeTab({ onClose }: { onClose: () => void }) {
  const [password, setPassword] = useState("");
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [batch, setBatch] = useState<{ batch: string; queued: number; skipped: string[] } | null>(null);
  const [rows, setRows] = useState<Row[]>([]);

  async function unlock(value: string, silent = false) {
    setError("");
    setBusy(true);
    try {
      setAccounts(await call<Account[]>("/api/accounts", value));
      setPassword(value);
      try { localStorage.setItem(KEY, value); } catch {}
    } catch (e) {
      // The first try has no password; "Wrong password" then just means one is needed.
      const message = (e as Error).message;
      if (!silent || message !== "Wrong password.") setError(message);
    }
    setBusy(false);
  }

  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(KEY); } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void unlock(saved ?? "", true);
  }, []);

  useEffect(() => {
    if (!batch) return;
    const load = () => call<Row[]>(`/api/status?batch=${batch.batch}`, password).then(setRows).catch(() => {});
    void load();
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [batch, password]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget));
    setError("");
    setBusy(true);
    try {
      setBatch(await call("/api/send", password, form));
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  return (
    <div className="compose-tab">
      <div className="compose-tab__header">
        <h2>New Message</h2>
        <button className="tb-btn tb-btn--plain" onClick={onClose} aria-label="Close">
          <Icon name="close" />
        </button>
      </div>
      {error && <p role="alert" className="compose-tab__error">{error}</p>}
      {!accounts ? (
        <form
          className="compose-tab__form"
          onSubmit={(e) => {
            e.preventDefault();
            void unlock(String(new FormData(e.currentTarget).get("password")));
          }}
        >
          <label className="compose-field">
            Password
            <input type="password" name="password" required />
          </label>
          <div className="compose-tab__actions">
            <button type="submit" className="btn btn--primary" disabled={busy}>
              {busy ? "Checking…" : "Continue"}
            </button>
          </div>
        </form>
      ) : batch ? (
        <div className="compose-tab__form" aria-live="polite">
          <p>
            {rows.filter((r) => r.status === "sent").length} of {batch.queued} sent.
            {batch.skipped.length > 0 && ` Skipped (stop list): ${batch.skipped.join(", ")}`}
          </p>
          <ul>
            {rows.map((r) => (
              <li key={r.recipient}>
                {r.recipient}: {r.status}
                {r.error ? ` (${r.error})` : ""}
              </li>
            ))}
          </ul>
          <div className="compose-tab__actions">
            <button type="button" className="btn" onClick={onClose}>Done</button>
          </div>
        </div>
      ) : (
        <form className="compose-tab__form" onSubmit={submit}>
          <label className="compose-field">
            From
            <select name="from">
              <option value="">Any account (takes turns)</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.email}</option>)}
            </select>
          </label>
          <label className="compose-field">
            To
            <textarea name="to" rows={2} required placeholder="One or more addresses. Each person gets a separate email." />
          </label>
          <label className="compose-field">
            Subject
            <input type="text" name="subject" required />
          </label>
          <textarea className="compose-tab__body" name="body" rows={12} required aria-label="Message" />
          <div className="compose-tab__actions">
            <button type="submit" className="btn btn--primary" disabled={busy}>
              <Icon name="send" /> {busy ? "Sending…" : "Send"}
            </button>
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}

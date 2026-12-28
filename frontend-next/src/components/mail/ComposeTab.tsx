"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/lib/icons";
import { call } from "@/lib/api";
import type { Draft } from "@/lib/mail";

type Account = { id: number; email: string };
type Row = { recipient: string; status: string; error: string | null };
type Batch = { batch: string; queued: number; skipped: string[] };

const MAX_BYTES = 3 * 1024 * 1024;

const encode = (file: File) =>
  new Promise<{ name: string; type: string; data: string }>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, type: file.type, data: String(reader.result).split(",")[1] ?? "" });
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });

export function ComposeTab({ draft, onClose }: { draft: Draft; onClose: (note?: string) => void }) {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [batch, setBatch] = useState<Batch | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  // Reply/forward/edit-draft keep the account the message already belongs to.
  // A brand-new message always takes turns across whichever accounts are connected.
  const from = draft.direct ? draft.accountId : "";
  const [picked, setPicked] = useState<File[]>([]);

  useEffect(() => {
    call<Account[]>("/api/accounts").then(setAccounts).catch((e) => setError((e as Error).message));
  }, []);

  useEffect(() => {
    if (!batch) return;
    const load = () => call<Row[]>(`/api/status?batch=${batch.batch}`).then(setRows).catch(() => {});
    void load();
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [batch]);

  async function submit(form: HTMLFormElement, saveOnly: boolean) {
    const fields = Object.fromEntries(new FormData(form)) as Record<string, string>;
    setError("");
    if (picked.reduce((n, f) => n + f.size, 0) > MAX_BYTES) return setError("Attachments can be 3 MB at most.");
    setBusy(true);
    try {
      const files = await Promise.all(picked.map(encode));
      if (saveOnly || draft.direct) {
        await call("/api/write", {
          ...fields,
          files,
          accountId: Number(from || accounts?.[0]?.id),
          draft: saveOnly,
          draftId: draft.draftId,
          threadId: draft.threadId,
          inReplyTo: draft.inReplyTo,
          references: draft.references,
          forwardOf: draft.forwardOf,
        });
        onClose(saveOnly ? "Draft saved." : "Message sent.");
        return;
      }
      setBatch(await call<Batch>("/api/send", { ...fields, from, files }));
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  return (
    <div className="compose-tab">
      <div className="compose-tab__header">
        <h2>{draft.title}</h2>
        <button className="tb-btn tb-btn--plain" onClick={() => onClose()} aria-label="Close">
          <Icon name="close" />
        </button>
      </div>
      {error && <p role="alert" className="compose-tab__error">{error}</p>}
      {!accounts ? (
        !error && <p>Loading your accounts…</p>
      ) : !accounts.length ? (
        <p>No Gmail account is connected. Add one in the back office first.</p>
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
            <button type="button" className="btn" onClick={() => onClose()}>Done</button>
          </div>
        </div>
      ) : (
        <form className="compose-tab__form" onSubmit={(e) => { e.preventDefault(); void submit(e.currentTarget, false); }}>
          <div className="compose-field-row">
            <label className="compose-field">
              Name (shown with the from address; leave blank for just the email)
              <input type="text" name="name" defaultValue={draft.name} placeholder="e.g. Daniel Reed" />
            </label>
            <label className="compose-field">
              Reply-To name (leave blank for just the address)
              <input type="text" name="replyToName" placeholder="e.g. Daniel Reed" />
            </label>
            <label className="compose-field">
              {draft.direct ? "Reply-To address (leave blank to use the sending account)" : "Reply-To address (required, so replies have a fixed destination)"}
              <input type="email" name="replyToEmail" required={!draft.direct} placeholder="e.g. daniel@gmail.com" />
            </label>
          </div>
          <label className="compose-field">
            To
            <textarea name="to" rows={2} required defaultValue={draft.to}
              placeholder={draft.direct ? "Addresses, separated by commas" : "One or more addresses. Each person gets a separate email."} />
          </label>
          {draft.direct && (
            <label className="compose-field">
              Cc
              <input type="text" name="cc" defaultValue={draft.cc} />
            </label>
          )}
          <label className="compose-field">
            Subject
            <input type="text" name="subject" required defaultValue={draft.subject} />
          </label>
          <textarea className="compose-tab__body" name="body" rows={12} required defaultValue={draft.body} aria-label="Message" />
          <label className="compose-field">
            Attach files
            <input type="file" multiple onChange={(e) => {
              const added = [...(e.target.files ?? [])];
              setPicked((list) => [...list, ...added]);
              e.target.value = "";
            }} />
          </label>
          {picked.length > 0 && (
            <div className="compose-field">
              {picked.map((f, i) => (
                <span key={i} className="compose-chip">
                  {f.name} ({Math.round(f.size / 1024) || 1} KB)
                  <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setPicked((list) => list.filter((_, n) => n !== i))}>×</button>
                </span>
              ))}
            </div>
          )}
          {draft.forwardOf && <p>The original attachments are included.</p>}
          <div className="compose-tab__actions">
            <button type="submit" className="btn btn--primary" disabled={busy}>
              <Icon name="send" /> {busy ? "Working…" : "Send"}
            </button>
            <button type="button" className="btn" disabled={busy}
              onClick={(e) => void submit(e.currentTarget.form!, true)}>Save Draft</button>
            <button type="button" className="btn" onClick={() => onClose()}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}


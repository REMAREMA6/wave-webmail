"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/lib/icons";
import { call, useDoc } from "@/lib/api";
import type { Draft } from "@/lib/mail";

type Account = { id: number; email: string };
type Row = { recipient: string; status: string; error: string | null };
type Batch = { batch: string; queued: number; skipped: string[] };
type Template = {
  id: string;
  label: string;
  name: string;
  replyToName: string;
  replyToEmail: string;
  subject: string;
  body: string;
};

const MAX_BYTES = 3 * 1024 * 1024;
// Only the sender/Reply-To details persist automatically between New Message sends — not the
// recipients, subject or body, which are specific to one message. "Clear" wipes this too.
const LAST_SENDER_KEY = "lf-compose-last-sender";

type Field = (n: string) => HTMLInputElement | HTMLTextAreaElement | null;
const fieldOf = (form: HTMLFormElement): Field => (n) =>
  form.elements.namedItem(n) as HTMLInputElement | HTMLTextAreaElement | null;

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
  const formRef = useRef<HTMLFormElement>(null);
  const restoredSender = useRef(false);
  // Templates (New Message only) save everything but the recipients, so each send still gets fresh addresses.
  const [templates, saveTemplates] = useDoc<Template[]>("templates", () => []);

  useEffect(() => {
    call<Account[]>("/api/accounts").then(setAccounts).catch((e) => setError((e as Error).message));
  }, []);

  // Restore the last-used sender Name / Reply-To once the form is on screen, so they don't
  // have to be retyped for every New Message. Reply/forward/edit-draft are left untouched.
  useEffect(() => {
    if (draft.direct || restoredSender.current || !accounts?.length || !formRef.current) return;
    restoredSender.current = true;
    try {
      const saved = localStorage.getItem(LAST_SENDER_KEY);
      if (!saved) return;
      const { name, replyToName, replyToEmail } = JSON.parse(saved) as Record<string, string>;
      const field = fieldOf(formRef.current);
      if (name) (field("name") as HTMLInputElement).value = name;
      if (replyToName) (field("replyToName") as HTMLInputElement).value = replyToName;
      if (replyToEmail) (field("replyToEmail") as HTMLInputElement).value = replyToEmail;
    } catch {
      // Private browsing or a corrupted value: just start blank.
    }
  }, [draft.direct, accounts]);

  function persistSender(form: HTMLFormElement) {
    if (draft.direct) return;
    const field = fieldOf(form);
    try {
      localStorage.setItem(LAST_SENDER_KEY, JSON.stringify({
        name: field("name")?.value ?? "",
        replyToName: field("replyToName")?.value ?? "",
        replyToEmail: field("replyToEmail")?.value ?? "",
      }));
    } catch {
      // Not critical: worst case it has to be retyped next time.
    }
  }

  function clearForm(form: HTMLFormElement) {
    for (const n of ["name", "replyToName", "replyToEmail", "to", "cc", "subject", "body"]) {
      const el = fieldOf(form)(n);
      if (el) el.value = "";
    }
    setPicked([]);
    try { localStorage.removeItem(LAST_SENDER_KEY); } catch { /* ignore */ }
  }

  function applyTemplate(form: HTMLFormElement, t: Template) {
    const field = fieldOf(form);
    (field("name") as HTMLInputElement).value = t.name;
    (field("replyToName") as HTMLInputElement).value = t.replyToName;
    (field("replyToEmail") as HTMLInputElement).value = t.replyToEmail;
    (field("subject") as HTMLInputElement).value = t.subject;
    (field("body") as HTMLTextAreaElement).value = t.body;
    persistSender(form);
  }

  function saveTemplate(form: HTMLFormElement) {
    const field = fieldOf(form);
    const subject = field("subject")?.value.trim() ?? "";
    const body = field("body")?.value.trim() ?? "";
    if (!subject || !body) return setError("Add a subject and a body before saving a template.");
    const label = window.prompt("Name this template:")?.trim();
    if (!label) return;
    const t: Template = {
      id: crypto.randomUUID(),
      label,
      name: field("name")?.value ?? "",
      replyToName: field("replyToName")?.value ?? "",
      replyToEmail: field("replyToEmail")?.value ?? "",
      subject,
      body,
    };
    saveTemplates((list) => [...(list ?? []), t]);
    setError("");
  }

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
        <p>No Gmail account is connected. Add one under Preferences, Accounts.</p>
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
        <form className="compose-tab__form" ref={formRef}
          onChange={(e) => persistSender(e.currentTarget)}
          onSubmit={(e) => { e.preventDefault(); void submit(e.currentTarget, false); }}>
          {!draft.direct && (
            <div className="compose-field-row">
              <label className="compose-field">
                Template
                <select defaultValue="" onChange={(e) => {
                  const id = e.currentTarget.value;
                  const form = e.currentTarget.form!;
                  e.currentTarget.value = "";
                  const t = (templates ?? []).find((x) => x.id === id);
                  if (t) applyTemplate(form, t);
                }}>
                  <option value="">— choose a template —</option>
                  {(templates ?? []).map((t) => (
                    <option key={t.id} value={t.id}>{t.label}</option>
                  ))}
                </select>
              </label>
              <button type="button" className="btn" onClick={(e) => clearForm(e.currentTarget.form!)}>Clear</button>
              <button type="button" className="btn" onClick={(e) => saveTemplate(e.currentTarget.form!)}>Save as Template</button>
            </div>
          )}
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


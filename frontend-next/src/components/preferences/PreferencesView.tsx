"use client";

import { useCallback, useEffect, useState } from "react";
import { defaultPrefs, Prefs, saveFile, useDoc, call } from "@/lib/api";
import { Chk, Group, Note, Row, Sel, TextArea } from "./fields";

const TABS = ["General", "Accounts", "Signature", "Import / Export"] as const;
type Tab = (typeof TABS)[number];
const DOCS = ["contacts", "events", "tasks", "prefs"] as const;

export function PreferencesView() {
  const [saved, save, error] = useDoc<Prefs>("prefs", defaultPrefs);
  const [edits, setEdits] = useState<Partial<Prefs>>({});
  const [tab, setTab] = useState<Tab>("General");

  if (!saved) {
    return (
      <section className="appview" data-app="prefs">
        <div className="prefs"><div className="prefs__pane">{error || "Loading preferences…"}</div></div>
      </section>
    );
  }

  const value: Prefs = { ...saved, ...edits };
  const dirty = Object.keys(edits).length > 0;
  const set = (patch: Partial<Prefs>) => setEdits((e) => ({ ...e, ...patch }));

  return (
    <section className="appview" data-app="prefs">
      <div className="prefs">
        <div className="prefs__toolbar">
          <button type="button" className="btn btn--primary" disabled={!dirty} onClick={() => { save(value); setEdits({}); }}>Save</button>
          <button type="button" className="btn" disabled={!dirty} onClick={() => setEdits({})}>Cancel</button>
          <span className="prefs__toolbar-spacer" />
          <span className="prefs__toolbar-title">{tab}</span>
        </div>
        <div className="prefs__tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t} type="button" className="prefs-tab" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t}</button>
          ))}
        </div>
        <div className="prefs__pane">
          {tab === "General" && (
            <Group title="Mail">
              <Row label="Messages per page:">
                <Sel value={value.pageSize} onChange={(pageSize) => set({ pageSize })} options={[["10", "10"], ["25", "25"], ["50", "50"]]} />
              </Row>
              <Row><Chk checked={value.markRead} onChange={(markRead) => set({ markRead })} label="Mark a message as read when it is opened" /></Row>
              <Row><Chk checked={value.confirmDelete} onChange={(confirmDelete) => set({ confirmDelete })} label="Ask before moving a message to Trash" /></Row>
            </Group>
          )}
          {tab === "Accounts" && <Accounts />}
          {tab === "Signature" && (
            <Group title="Signature">
              <Row top><TextArea value={value.signature} onChange={(signature) => set({ signature })} rows={6} label="Signature" /></Row>
              <Note>Added under new messages, replies and forwards. Press Save.</Note>
            </Group>
          )}
          {tab === "Import / Export" && <ImportExport />}
        </div>
      </div>
    </section>
  );
}

type Gmail = { id: number; email: string; status: string };

function Accounts() {
  const [list, setList] = useState<Gmail[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    call<Gmail[]>("/api/gmail").then(setList).catch((e) => setError((e as Error).message));
  }, []);

  // Google opens in another tab, so look again when this one comes back.
  useEffect(() => {
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [load]);

  async function add() {
    setError("");
    // Opened at once, inside the click, so the browser does not block it.
    const tab = window.open("", "_blank");
    try {
      const { url } = await call<{ url: string }>("/api/gmail/connect", {});
      if (tab) tab.location.href = url;
      else window.location.href = url;
    } catch (e) {
      tab?.close();
      setError((e as Error).message);
    }
  }

  async function remove(a: Gmail) {
    if (!window.confirm(`Remove ${a.email}?`)) return;
    setError("");
    try {
      await call("/api/gmail/remove", { id: a.id });
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Group title="Connected Gmail accounts">
      {!list && !error && <Row>Loading…</Row>}
      {list?.length === 0 && <Row>No Gmail account is connected.</Row>}
      {list?.map((a) => (
        <Row key={a.id}>
          <span>{a.email}{a.status === "ok" ? "" : " (sign-in expired: add it again)"} </span>
          <button type="button" className="btn btn--small" aria-label={`Remove ${a.email}`} onClick={() => void remove(a)}>Remove</button>
        </Row>
      ))}
      <Row><button type="button" className="btn btn--small" onClick={() => void add()}>Add Gmail account</button></Row>
      {error && <Note>{error}</Note>}
      <Note>Google may warn that the app is not verified. Choose Advanced, then continue.</Note>
    </Group>
  );
}

function ImportExport() {
  const [message, setMessage] = useState("");

  async function exportAll() {
    try {
      const entries = await Promise.all(DOCS.map(async (key) => [key, (await call<{ value: unknown }>(`/api/data/${key}`)).value]));
      saveFile("larkfield-backup.json", new Blob([JSON.stringify(Object.fromEntries(entries), null, 2)], { type: "application/json" }));
    } catch (e) {
      setMessage((e as Error).message);
    }
  }

  async function importFile(file: File) {
    try {
      const data = JSON.parse(await file.text());
      const found = DOCS.filter((k) => (k === "prefs" ? data[k] && typeof data[k] === "object" : Array.isArray(data[k])));
      if (!found.length) throw new Error("This is not a Larkfield backup file.");
      if (!window.confirm(`Replace your ${found.join(", ")} with the ones in this file?`)) return;
      for (const key of found) await call(`/api/data/${key}`, { value: data[key] }, "PUT");
      setMessage("Imported.");
    } catch (e) {
      setMessage((e as Error).message);
    }
  }

  return (
    <>
      <Group title="Export">
        <Row><button type="button" className="btn btn--small" onClick={exportAll}>Export</button></Row>
        <Note>Downloads your contacts, calendar, tasks and settings in one file.</Note>
      </Group>
      <Group title="Import">
        <Row label="Backup file:">
          <input type="file" accept="application/json" onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void importFile(file);
            e.target.value = "";
          }} />
        </Row>
        {message && <Note>{message}</Note>}
      </Group>
    </>
  );
}

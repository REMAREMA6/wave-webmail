"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MailSidebar, View } from "./MailSidebar";
import { MailToolbar } from "./MailToolbar";
import { MessageList } from "./MessageList";
import { ReadingPane } from "./ReadingPane";
import { ComposeTab } from "./ComposeTab";
import { tagItems } from "../common/Menu";
import { call, defaultPrefs, Prefs, useDoc } from "@/lib/api";
import { Draft, editDraft, forward, FullMessage, Message, newDraft, reply } from "@/lib/mail";

type Pane = "bottom" | "right" | "off";

export function MailView({
  search, composeTo, onComposed, onClearSearch,
}: {
  search: string;
  composeTo: string | null;
  onComposed: () => void;
  onClearSearch: () => void;
}) {
  const [prefs] = useDoc<Prefs>("prefs", defaultPrefs);
  const [view, setView] = useState<View>({ folder: "inbox" });
  const [rows, setRows] = useState<Message[]>([]);
  const [status, setStatus] = useState("Loading…");
  const [limit, setLimit] = useState(0);
  const [selected, setSelected] = useState<Message | null>(null);
  const [full, setFull] = useState<FullMessage | null>(null);
  const [readStatus, setReadStatus] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [tags, setTags] = useState<string[]>([]);
  const [accounts, setAccounts] = useState<{ id: number; email: string }[]>([]);
  const [pane, setPane] = useState<Pane>("right");
  const [note, setNote] = useState("");
  const latest = useRef(0);
  const signature = prefs?.signature ?? "";
  const pageSize = Number(prefs?.pageSize ?? 25);
  const wanted = limit || pageSize;
  const ready = prefs !== null;

  // A "Done." or "Tagged ..." note gives way to the message count again after a few seconds.
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(""), 6000);
    return () => clearTimeout(timer);
  }, [note]);

  const load = useCallback(async () => {
    if (!ready) return;
    const run = ++latest.current;
    const params = new URLSearchParams({ folder: search ? "all" : view.folder, limit: String(wanted) });
    const q = search || view.q;
    if (q) params.set("q", q);
    if (view.tag && !search) params.set("tag", view.tag);
    if (view.account) params.set("account", String(view.account));
    try {
      const data = await call<{ messages: Message[]; errors: string[] }>(`/api/mail?${params}`);
      if (run !== latest.current) return;
      setRows(data.messages);
      setStatus(data.errors.join(" ") || "No results found.");
      if (data.errors.length) setNote(data.errors.join(" "));
    } catch (e) {
      if (run === latest.current) setStatus((e as Error).message);
    }
    call<Record<string, number>>(`/api/counts${view.account ? `?account=${view.account}` : ""}`).then(setCounts).catch(() => {});
  }, [ready, view, search, wanted]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRows([]);
    setStatus("Loading…");
    setSelected(null);
    setFull(null);
    setNote("");
    void load();
  }, [load]);

  useEffect(() => {
    call<{ id: number; email: string }[]>("/api/accounts").then(setAccounts).catch(() => {});
    call<string[]>("/api/tags").then(setTags).catch(() => {});
  }, []);

  useEffect(() => {
    if (composeTo === null || !ready) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft(newDraft(signature, composeTo));
    onComposed();
  }, [composeTo, ready, signature, onComposed]);

  async function open(m: Message) {
    setSelected(m);
    setFull(null);
    setReadStatus("Opening…");
    try {
      const message = await call<FullMessage>(`/api/message?account=${m.accountId}&id=${m.id}`);
      setFull(message);
      if (m.unread && (prefs?.markRead ?? true)) void act("read", m);
    } catch (e) {
      setReadStatus((e as Error).message);
    }
  }

  async function act(action: string, m: Message | null = selected, tag?: string) {
    if (!m) return;
    try {
      await call("/api/action", { action, tag, messages: [{ accountId: m.accountId, id: m.id }] });
    } catch (e) {
      setNote((e as Error).message);
      return;
    }
    const changes: Record<string, Partial<Message>> = {
      read: { unread: false }, unread: { unread: true }, flag: { flagged: true }, unflag: { flagged: false },
    };
    if (changes[action]) {
      setRows((r) => r.map((x) => (x.id === m.id ? { ...x, ...changes[action] } : x)));
      setSelected((s) => (s?.id === m.id ? { ...s, ...changes[action] } : s));
    } else {
      setNote(action === "tag" ? `Tagged ${tag}.` : action === "untag" ? `Removed ${tag}.` : "Done.");
      await load();
      // The message has left this list.
      if (action !== "tag" && action !== "untag") { setSelected(null); setFull(null); }
      else call<FullMessage>(`/api/message?account=${m.accountId}&id=${m.id}`).then((f) => { setSelected(f); setFull(f); }).catch(() => {});
      return;
    }
    call<Record<string, number>>(`/api/counts${view.account ? `?account=${view.account}` : ""}`).then(setCounts).catch(() => {});
  }

  async function remove() {
    if (!selected) return;
    if (view.folder === "drafts") {
      if (!window.confirm("Delete this draft for good?")) return;
      try {
        await call("/api/discard", { accountId: selected.accountId, id: selected.id });
        setSelected(null);
        setFull(null);
        await load();
      } catch (e) {
        setNote((e as Error).message);
      }
      return;
    }
    if (view.folder === "trash") return setNote("This is already in Trash. Gmail empties Trash after 30 days.");
    if (prefs?.confirmDelete && !window.confirm("Move this message to Trash?")) return;
    await act("trash");
  }

  async function newTag() {
    const name = window.prompt("Tag name")?.trim();
    if (!name) return;
    try {
      await call("/api/tags", { name });
      setTags(await call<string[]>("/api/tags"));
    } catch (e) {
      setNote((e as Error).message);
    }
  }

  function toggleTag(name: string, mine: boolean) {
    void act(mine ? "untag" : "tag", selected, name).then(() => call<string[]>("/api/tags").then(setTags));
  }

  const compose = (make: (m: FullMessage) => Draft) => () => full && setDraft(make(full));
  const doReply = compose((m) => reply(m, false, signature));
  const doReplyAll = compose((m) => reply(m, true, signature));
  const doForward = compose((m) => forward(m, signature));

  function readMore() {
    const box = document.querySelector<HTMLElement>(".msgview__scroll");
    if (box && box.scrollTop + box.clientHeight < box.scrollHeight - 4) {
      box.scrollBy({ top: box.clientHeight - 20, behavior: "smooth" });
      return;
    }
    const from = selected ? rows.findIndex((r) => r.id === selected.id) + 1 : 0;
    const next = rows.slice(from).find((r) => r.unread);
    if (next) void open(next);
    else setNote("No more unread messages in this list.");
  }

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    keys.current = (e) => {
      const el = e.target as HTMLElement;
      if (draft || el.closest("input, textarea, select") || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "c") setDraft(newDraft(signature));
      else if (e.key === "r") doReply();
      else if (e.key === "a") doReplyAll();
      else if (e.key === "f") doForward();
      else if (e.key === "Delete") void remove();
      else if (e.key === " " && !el.closest("button")) { e.preventDefault(); readMore(); }
    };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keys.current(e);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  if (draft) {
    return (
      <section className="appview" data-app="mail">
        <ComposeTab draft={draft} onClose={(message) => { setDraft(null); if (message) { setNote(message); void load(); } }} />
      </section>
    );
  }

  const mine = full?.tags ?? [];
  const moveItems = [
    { label: "Inbox", onClick: () => act(view.folder === "trash" ? "untrash" : view.folder === "junk" ? "notspam" : "inbox") },
    { label: "Archive", onClick: () => act("archive") },
    { label: "Junk", onClick: () => act("spam") },
    { label: "Trash", onClick: () => act("trash") },
  ];
  const actionItems = [
    { label: selected?.unread ? "Mark as Read" : "Mark as Unread", onClick: () => act(selected?.unread ? "read" : "unread") },
    { label: selected?.flagged ? "Remove Flag" : "Flag", onClick: () => act(selected?.flagged ? "unflag" : "flag") },
    { label: "Print", onClick: () => window.print() },
  ];
  const viewItems = (["right", "bottom", "off"] as Pane[]).map((p) => ({
    label: p === "off" ? "No reading pane" : `Reading pane on the ${p}`,
    checked: pane === p,
    onClick: () => setPane(p),
  }));
  const meta = note || (rows.length ? `${rows.length} messages` : "");

  return (
    <section className="appview" data-app="mail">
      <MailSidebar
        view={search ? { folder: "", account: view.account } : view}
        counts={counts} tags={tags} accounts={accounts}
        onView={(next) => { onClearSearch(); setLimit(0); setView(next); }}
        onCompose={() => setDraft(newDraft(signature))}
        onNewTag={newTag}
      />
      <main className="main">
        <MailToolbar
          hasSelection={!!full}
          isDrafts={view.folder === "drafts"}
          isJunk={view.folder === "junk"}
          isTrash={view.folder === "trash"}
          meta={meta}
          onEdit={compose(editDraft)}
          onReply={doReply}
          onReplyAll={doReplyAll}
          onForward={doForward}
          onDelete={remove}
          onSpam={() => act(view.folder === "junk" ? "notspam" : "spam")}
          onRestore={() => act("untrash")}
          onReadMore={readMore}
          moveItems={moveItems}
          tagMenu={tagItems(tags, mine, (t) => toggleTag(t, mine.includes(t)))}
          actionItems={actionItems}
          viewItems={viewItems}
        />
        <div className="mail-body">
          <div className={"mail-workspace" + (pane === "bottom" ? " mail-workspace--bottom" : "")}>
            <div className="list-pane">
              {search && (
                <div style={{ padding: "4px 8px" }}>
                  Results for “{search}” <button type="button" className="btn btn--small" onClick={onClearSearch}>Clear</button>
                </div>
              )}
              <MessageList
                rows={rows}
                selectedId={selected?.id ?? null}
                showRecipient={!search && (view.folder === "sent" || view.folder === "drafts")}
                empty={status}
                onSelect={open}
                onFlag={(m) => act(m.flagged ? "unflag" : "flag", m)}
                onMore={rows.length >= wanted && wanted < 100 ? () => setLimit(Math.min(100, wanted + pageSize)) : undefined}
              />
            </div>
            {pane !== "off" && <div style={{ flex: 1, minWidth: 0, minHeight: 0, overflow: "hidden" }}><ReadingPane message={full} status={selected ? readStatus : ""} /></div>}
          </div>
        </div>
      </main>
    </section>
  );
}

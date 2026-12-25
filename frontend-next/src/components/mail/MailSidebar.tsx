"use client";

import { Icon } from "@/lib/icons";
import { CATALOG } from "@/lib/catalog";
import { Menu } from "../common/Menu";

export type View = { folder: string; q?: string; tag?: string; account?: number };

export function MailSidebar({
  view, counts, tags, accounts, onView, onCompose, onNewTag,
}: {
  view: View;
  counts: Record<string, number>;
  tags: string[];
  accounts: { id: number; email: string }[];
  onView: (view: View) => void;
  onCompose: () => void;
  onNewTag: () => void;
}) {
  const item = (key: string, icon: string, label: string, active: boolean, next: View, count = 0) => (
    <button key={key} type="button" className="folder" aria-current={active} title={label} onClick={() => onView(next)}>
      <span className="folder__icon"><Icon name={icon} /></span>
      <span className="folder__label">{label}</span>
      {count > 0 && <span className="folder__count"> ({count})</span>}
    </button>
  );
  const plain = !view.q && !view.tag;
  return (
    <aside className="sidebar">
      <div className="newmsg-wrap">
        <button className="newmsg" title="Compose a new message [c]" onClick={onCompose}>
          <span className="newmsg__icon" aria-hidden="true" />
          New Message
        </button>
        <Menu className="newmsg__caret" title="New item menu" label="▾" header="New:"
          items={[{ label: "New Message", onClick: onCompose }, { label: "New Tag", onClick: onNewTag }]} />
      </div>
      <section className="side-group">
        <h2 className="side-group__title">Mail Folders</h2>
        <div className="folder-list">
          {CATALOG.folders.map((f) =>
            item(f.id, f.icon, f.label, plain && view.folder === f.id, { folder: f.id, account: view.account }, counts[f.id]))}
        </div>
      </section>
      <section className="side-group">
        <h2 className="side-group__title">Accounts</h2>
        <div className="folder-list">
          {item("all", "personCard", "All accounts", !view.account, { ...view, account: undefined })}
          {accounts.map((a) => item(String(a.id), "person", a.email, view.account === a.id, { ...view, account: a.id }))}
        </div>
      </section>
      <section className="side-group">
        <h2 className="side-group__title">Searches</h2>
        <div className="folder-list">
          {CATALOG.searches.map((s) =>
            item(s.q, "search", s.label, view.q === s.q, { folder: "all", q: s.q, account: view.account }))}
        </div>
      </section>
      <section className="side-group">
        <h2 className="side-group__title">Tags</h2>
        <div className="folder-list">
          {tags.map((t) => item(t, "tag", t, view.tag === t, { folder: "all", tag: t, account: view.account }))}
          {!tags.length && <button type="button" className="folder" onClick={onNewTag}><span className="folder__icon"><Icon name="plus" /></span><span className="folder__label">New tag</span></button>}
        </div>
      </section>
    </aside>
  );
}

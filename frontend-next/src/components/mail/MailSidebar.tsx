"use client";

import { Icon } from "@/lib/icons";
import { CATALOG, Folder } from "@/lib/catalog";

const ICON_MAP: Record<Folder["icon"], string> = {
  fInbox: "mail",
  fSent: "sent",
  fDraft: "draft",
  fJunk: "junk",
  fTrash: "trash",
  fArchive: "archive",
  fFolder: "folder",
  fJunkMail: "junk",
};

export function MailSidebar({
  folders,
  activeFolderId,
  onSelectFolder,
  onCompose,
}: {
  folders: Folder[];
  activeFolderId: string;
  onSelectFolder: (id: string) => void;
  onCompose: () => void;
}) {
  return (
    <aside className="sidebar">
      <div className="newmsg-wrap">
        <button className="newmsg" title="Compose a new message [c]" onClick={onCompose}>
          <span className="newmsg__icon" aria-hidden="true" />
          New Message
        </button>
        <button className="newmsg__caret" title="New" aria-label="New item menu" aria-haspopup="true">
          ▾
        </button>
      </div>
      <section className="side-group">
        <h2 className="side-group__title">Mail Folders</h2>
        <div className="folder-list">
          {folders.map((f) => (
            <button
              key={f.id}
              type="button"
              className="folder"
              aria-current={activeFolderId === f.id}
              onClick={() => onSelectFolder(f.id)}
            >
              <span className="folder__icon"><Icon name={ICON_MAP[f.icon]} /></span>
              <span className="folder__label">{f.label}</span>
              {f.unread > 0 && <span className="folder__count"> ({f.unread})</span>}
            </button>
          ))}
        </div>
      </section>
      <section className="side-group">
        <h2 className="side-group__title">Searches</h2>
        <div className="folder-list">
          {CATALOG.searches.map((n) => (
            <button key={n} type="button" className="folder"><span className="folder__icon"><Icon name="search" /></span><span className="folder__label">{n}</span></button>
          ))}
        </div>
      </section>
      <section className="side-group">
        <h2 className="side-group__title">Tags</h2>
        <div className="folder-list">
          {CATALOG.tags.map((n) => (
            <button key={n} type="button" className="folder"><span className="folder__icon"><Icon name="tag" /></span><span className="folder__label">{n}</span></button>
          ))}
        </div>
      </section>
    </aside>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/lib/icons";
import { CONTACT_FOLDERS, loadContactList, Contact } from "@/lib/contactsData";

const ALPHA = ["All", "123", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")];
const PAGE_SIZE = 100;

function alphaFilter(list: Contact[], alpha: string) {
  if (alpha === "All") return list;
  return list.filter((c) => {
    const name = c.displayName === "<No Name>" ? c.attrs.email || c.attrs.fullName || c.listLabel : c.displayName;
    const ch = String(name || "").trim().charAt(0).toUpperCase();
    if (alpha === "123") return /[0-9]/.test(ch);
    return ch === alpha;
  });
}

export function ContactsView() {
  const [folderId, setFolderId] = useState("7");
  const [alpha, setAlpha] = useState("All");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [rows, setRows] = useState<Contact[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    loadContactList(folderId).then(({ rows: r, total: t }) => {
      if (cancelled) return;
      setRows(r);
      setTotal(t);
      setLoading(false);
      setSelectedId(r.length ? r[0].id : null);
    });
    return () => {
      cancelled = true;
    };
  }, [folderId]);

  const visible = useMemo(() => alphaFilter(rows, alpha), [rows, alpha]);
  const shown = visible.slice(0, limit);
  const selected = visible.find((c) => c.id === selectedId) || null;
  /* "All" with nothing filtered out is the only case the true folder total
   * (which can exceed what's actually fetched, e.g. Emailed Contacts) applies */
  const effectiveTotal = alpha === "All" ? Math.max(total, visible.length) : visible.length;

  function selectFolder(fid: string) {
    setFolderId(fid);
    setAlpha("All");
    setLimit(PAGE_SIZE);
  }

  const countText = loading
    ? ""
    : effectiveTotal > limit
    ? `${Math.min(limit, visible.length)} of ${effectiveTotal} contacts`
    : `${effectiveTotal} ${effectiveTotal === 1 ? "contact" : "contacts"}`;

  const activeFolder = CONTACT_FOLDERS.find((f) => f.id === folderId);

  return (
    <section className="appview" data-app="contacts">
      <aside className="sidebar">
        <div className="newmsg-wrap">
          <button className="newmsg" title="Create a new contact">New Contact</button>
          <button className="newmsg__caret" title="New" aria-label="New item menu" aria-haspopup="true">▾</button>
        </div>
        <section className="side-group">
          <h2 className="side-group__title">Contact Lists</h2>
          <div className="folder-list">
            {CONTACT_FOLDERS.map((f) => (
              <button
                key={f.id}
                type="button"
                className="folder contact-tree__item"
                aria-current={folderId === f.id}
                onClick={() => selectFolder(f.id)}
              >
                <span className="folder__icon"><Icon name={f.id === "3" ? "trash" : f.icon} /></span>
                <span className="folder__label">{f.label}</span>
              </button>
            ))}
          </div>
        </section>
        <section className="side-group">
          <h2 className="side-group__title">Searches</h2>
          <div className="folder-list" />
        </section>
        <section className="side-group">
          <h2 className="side-group__title">Tags</h2>
          <div className="folder-list" />
        </section>
      </aside>
      <main className="main">
        <div className="toolbar" role="toolbar" aria-label="Contact actions">
          <button className="tb-btn" disabled={!selected} title="Edit the selected item [e]"><Icon name="edit" /> Edit</button>
          <button className="tb-btn" disabled={!selected} title="Move selected item(s) to Trash [Del]"><Icon name="trash" /> Delete</button>
          <button className="tb-btn tb-btn--icon" disabled={!selected} title="Move selected item(s)" aria-haspopup="true"><Icon name="move" /></button>
          <button className="tb-btn tb-btn--icon" disabled={!selected} title="Tag selected item(s)" aria-haspopup="true"><Icon name="tag" /></button>
          <button className="tb-btn tb-btn--icon" disabled={!selected} title="Print selected item(s)"><Icon name="print" /></button>
          <button className="tb-btn" title="Actions" aria-haspopup="true">Actions<span className="caret">▾</span></button>
        </div>
        <div className="contacts-body">
          <div className="contacts-list-pane" data-role="list">
            <div className="contacts-count">{countText}</div>
            <div className="contact-alpha" role="toolbar" aria-label="Alphabetical filter">
              {ALPHA.map((a) => (
                <button
                  key={a}
                  type="button"
                  className={"contact-alpha__item" + (alpha === a ? " is-active" : "")}
                  onClick={() => {
                    setAlpha(a);
                    setLimit(PAGE_SIZE);
                  }}
                >
                  {a}
                </button>
              ))}
            </div>
            {shown.length ? (
              shown.map((c) => {
                const isNoName = c.displayName === "<No Name>";
                const label = isNoName ? ("<No Name> " + (c.attrs.email || c.fileAs || "")).trim() : c.listLabel;
                return (
                  <div
                    key={c.id}
                    className={"contact-row" + (c.id === selectedId ? " Row-selected Row-focused" : "")}
                    role="option"
                    tabIndex={0}
                    aria-selected={c.id === selectedId}
                    onClick={() => setSelectedId(c.id)}
                  >
                    <span className="contact-row__avatar"><Icon name="person" /></span>
                    <span className="contact-row__name">{label}</span>
                  </div>
                );
              })
            ) : (
              <div className="contacts-empty">{loading ? "Loading contacts…" : "No results found."}</div>
            )}
            {visible.length > shown.length && (
              <div
                className="contacts-empty c-more"
                role="button"
                tabIndex={0}
                onClick={() => setLimit((l) => l + PAGE_SIZE)}
              >
                Scroll for more…
              </div>
            )}
          </div>
          <div className="contact-details" data-role="details">
            {!selected ? (
              <div className="cd-empty">Select a contact to view details.</div>
            ) : (
              <>
                <div className="cd-head">
                  <div className="cd-avatar"><Icon name="person" /></div>
                  <div>
                    <div className="cd-name">Contact</div>
                    <div className="cd-folder">
                      <Icon name={activeFolder?.id === "3" ? "trash" : activeFolder?.icon || "contacts"} />
                      <span>{activeFolder?.label || "Contacts"}</span>
                    </div>
                  </div>
                </div>
                {selected.attrs.email ? (
                  <dl className="cd-fields">
                    <dt>Email:</dt>
                    <dd>{selected.attrs.email}</dd>
                  </dl>
                ) : (
                  <div className="cd-empty">No details for this contact.</div>
                )}
              </>
            )}
          </div>
        </div>
      </main>
    </section>
  );
}

"use client";

import { useState } from "react";
import { Icon } from "@/lib/icons";
import { CONTACT_FOLDERS, Contact, contactName, sampleContacts } from "@/lib/contactsData";
import { saveFile, useDoc } from "@/lib/api";
import { Menu, tagItems } from "../common/Menu";
import { Modal } from "../common/Modal";

const ALPHA = ["All", "123", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")];
const PAGE_SIZE = 100;
const FIELDS = [["firstName", "First name"], ["lastName", "Last name"], ["email", "Email"], ["phone", "Phone"]] as const;

function toCsv(list: Contact[]) {
  const cell = (v: string) => `"${v.replace(/"/g, '""').replace(/^[=+\-@]/, "'$&")}"`;
  return [["First name", "Last name", "Email", "Phone", "Notes"], ...list.map((c) => [c.firstName, c.lastName, c.email, c.phone, c.notes])]
    .map((row) => row.map(cell).join(",")).join("\r\n");
}

export function ContactsView({ search, onEmail }: { search: string; onEmail: (email: string) => void }) {
  const [all, setAll, error] = useDoc<Contact[]>("contacts", sampleContacts);
  const [folder, setFolder] = useState<Contact["folder"]>("contacts");
  const [tag, setTag] = useState("");
  const [alpha, setAlpha] = useState("All");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ contact: Contact | null } | null>(null);

  const list = all ?? [];
  const tags = [...new Set(list.flatMap((c) => c.tags))].sort();
  const term = search.toLowerCase();
  const inView = list.filter((c) =>
    term ? `${contactName(c)} ${c.email} ${c.phone}`.toLowerCase().includes(term)
      : tag ? c.tags.includes(tag) && c.folder !== "trash"
      : c.folder === folder);
  const visible = inView
    .filter((c) => {
      const first = contactName(c).charAt(0).toUpperCase();
      return alpha === "All" || (alpha === "123" ? /[0-9]/.test(first) : first === alpha);
    })
    .sort((a, b) => contactName(a).localeCompare(contactName(b)));
  const shown = visible.slice(0, limit);
  const selected = visible.find((c) => c.id === selectedId) ?? shown[0] ?? null;

  const change = (id: string, patch: Partial<Contact>) => setAll((l) => l.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  function show(next: Contact["folder"], nextTag = "") {
    setFolder(next);
    setTag(nextTag);
    setAlpha("All");
    setLimit(PAGE_SIZE);
    setSelectedId(null);
  }

  function remove() {
    if (!selected) return;
    if (selected.folder !== "trash") return change(selected.id, { folder: "trash" });
    if (window.confirm(`Delete ${contactName(selected)} for good?`)) setAll((l) => l.filter((c) => c.id !== selected.id));
  }

  function save() {
    const form = new FormData(document.getElementById("contact-form") as HTMLFormElement);
    const get = (k: string) => String(form.get(k) ?? "").trim();
    const values = { firstName: get("firstName"), lastName: get("lastName"), email: get("email"), phone: get("phone"), notes: get("notes") };
    if (!values.email && !values.firstName) {
      window.alert("Enter a name or an email address.");
      return false;
    }
    const old = editing?.contact;
    if (old) change(old.id, values);
    else {
      const id = crypto.randomUUID();
      setAll((l) => [...l, { id, ...values, folder: "contacts", tags: [] }]);
      show("contacts");
      setSelectedId(id);
    }
    return true;
  }

  return (
    <section className="appview" data-app="contacts">
      <aside className="sidebar">
        <div className="newmsg-wrap">
          <button className="newmsg" title="Create a new contact" disabled={!all} onClick={() => setEditing({ contact: null })}>New Contact</button>
          <Menu className="newmsg__caret" title="New item menu" label="▾" header="New:" disabled={!all}
            items={[{ label: "New Contact", onClick: () => setEditing({ contact: null }) }]} />
        </div>
        <section className="side-group">
          <h2 className="side-group__title">Contact Lists</h2>
          <div className="folder-list">
            {CONTACT_FOLDERS.map((f) => (
              <button key={f.id} type="button" className="folder contact-tree__item"
                aria-current={!tag && !term && folder === f.id} onClick={() => show(f.id)}>
                <span className="folder__icon"><Icon name={f.icon} /></span>
                <span className="folder__label">{f.label}</span>
              </button>
            ))}
          </div>
        </section>
        <section className="side-group">
          <h2 className="side-group__title">Tags</h2>
          <div className="folder-list">
            {tags.map((t) => (
              <button key={t} type="button" className="folder" aria-current={tag === t} onClick={() => show(folder, t)}>
                <span className="folder__icon"><Icon name="tag" /></span>
                <span className="folder__label">{t}</span>
              </button>
            ))}
            {!tags.length && <div className="contacts-empty">Tag a contact to see it here.</div>}
          </div>
        </section>
      </aside>
      <main className="main">
        <div className="toolbar" role="toolbar" aria-label="Contact actions">
          <button className="tb-btn" disabled={!selected} onClick={() => setEditing({ contact: selected })} title="Edit the selected item"><Icon name="edit" /> Edit</button>
          <button className="tb-btn" disabled={!selected} onClick={remove} title="Move to Trash"><Icon name="trash" /> Delete</button>
          <Menu className="tb-btn tb-btn--icon" title="Move selected item" disabled={!selected} label={<Icon name="move" />}
            items={CONTACT_FOLDERS.map((f) => ({ label: f.label, checked: selected?.folder === f.id, onClick: () => selected && change(selected.id, { folder: f.id }) }))} />
          <Menu className="tb-btn tb-btn--icon" title="Tag selected item" disabled={!selected} label={<Icon name="tag" />}
            items={tagItems(tags, selected?.tags ?? [], (t) => selected && change(selected.id, {
              tags: selected.tags.includes(t) ? selected.tags.filter((x) => x !== t) : [...selected.tags, t],
            }))} />
          <button className="tb-btn tb-btn--icon" disabled={!selected} onClick={() => window.print()} title="Print"><Icon name="print" /></button>
          <Menu title="Actions" label={<>Actions<span className="caret">▾</span></>} items={[
            { label: "Email this contact", disabled: !selected?.email, onClick: () => selected && onEmail(selected.email) },
            { label: "Export this list (CSV)", disabled: !visible.length, onClick: () => saveFile("contacts.csv", new Blob([toCsv(visible)], { type: "text/csv" })) },
          ]} />
        </div>
        <div className="contacts-body">
          <div className="contacts-list-pane" data-role="list">
            <div className="contacts-count">{all ? `${visible.length} ${visible.length === 1 ? "contact" : "contacts"}` : ""}</div>
            <div className="contact-alpha" role="toolbar" aria-label="Alphabetical filter">
              {ALPHA.map((a) => (
                <button key={a} type="button" className={"contact-alpha__item" + (alpha === a ? " is-active" : "")}
                  onClick={() => { setAlpha(a); setLimit(PAGE_SIZE); }}>
                  {a}
                </button>
              ))}
            </div>
            {shown.length ? (
              shown.map((c) => (
                <div key={c.id} className={"contact-row" + (c.id === selected?.id ? " Row-selected Row-focused" : "")}
                  role="option" tabIndex={0} aria-selected={c.id === selected?.id}
                  onClick={() => setSelectedId(c.id)} onKeyDown={(e) => e.key === "Enter" && setSelectedId(c.id)}>
                  <span className="contact-row__avatar"><Icon name="person" /></span>
                  <span className="contact-row__name">{contactName(c)}</span>
                </div>
              ))
            ) : (
              <div className="contacts-empty">{error || (all ? "No results found." : "Loading contacts…")}</div>
            )}
            {visible.length > shown.length && (
              <button type="button" className="btn c-more" onClick={() => setLimit((l) => l + PAGE_SIZE)}>Show more</button>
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
                    <div className="cd-name">{contactName(selected)}</div>
                    <div className="cd-folder">{CONTACT_FOLDERS.find((f) => f.id === selected.folder)?.label}{selected.tags.length ? ` · ${selected.tags.join(", ")}` : ""}</div>
                  </div>
                </div>
                <dl className="cd-fields">
                  {selected.email && <><dt>Email:</dt><dd>{selected.email}</dd></>}
                  {selected.phone && <><dt>Phone:</dt><dd>{selected.phone}</dd></>}
                  {selected.notes && <><dt>Notes:</dt><dd>{selected.notes}</dd></>}
                </dl>
              </>
            )}
          </div>
        </div>
      </main>

      {editing && (
        <Modal title={editing.contact ? "Edit Contact" : "New Contact"} onClose={() => setEditing(null)}
          buttons={[{ label: "Cancel" }, { label: "Save", primary: true, onClick: save }]}>
          <form id="contact-form" className="compose-tab__form" onSubmit={(e) => e.preventDefault()}>
            {FIELDS.map(([key, label]) => (
              <label key={key} className="compose-field">{label}
                <input name={key} type={key === "email" ? "email" : "text"} defaultValue={editing.contact?.[key] ?? ""} />
              </label>
            ))}
            <label className="compose-field">Notes<textarea name="notes" defaultValue={editing.contact?.notes ?? ""} /></label>
          </form>
        </Modal>
      )}
    </section>
  );
}

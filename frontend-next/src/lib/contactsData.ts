/* Real contact rows decoded from the original clone's data/contacts.js gzip
 * pack, fetched at runtime from /data/*.json (not bundled — the emailed list
 * alone is ~9,900 rows). Folder wiring mirrors the original's js/store.js +
 * js/contacts.js exactly: pack.contacts backs BOTH "Contacts" (7) and
 * "addressbook" (258); pack.recent backs "RecentAddresses" (257); pack.emailed
 * backs "Emailed Contacts" (13); "Distribution Lists" (-18) and "Trash" (3)
 * are genuinely empty — the reference never captured anything for them. */

export type ContactAttrs = {
  email?: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
};

export type Contact = {
  id: string;
  attrs: ContactAttrs;
  date: number;
  displayName: string;
  listLabel: string;
  fileAs: string;
};

/* Compact tuple form on the wire: [id, email, fullName, firstName, lastName] */
type RawRow = [number, string, string, string, string];

function makeContact(r: RawRow): Contact {
  const [id, email, fullName, firstName, lastName] = r;
  const attrs: ContactAttrs = { email: email || undefined, firstName: firstName || undefined, lastName: lastName || undefined, fullName: fullName || undefined };
  const first = firstName || "";
  const last = lastName || "";
  let displayName = "";
  if (first || last) displayName = (first + " " + last).trim();
  else if (fullName) displayName = fullName;
  else displayName = "<No Name>";
  const listLabel = first || last || fullName ? displayName : fullName || displayName;
  return { id: String(id), attrs, date: 0, displayName, listLabel, fileAs: "" };
}

function sortContacts(arr: Contact[]): Contact[] {
  return [...arr].sort((a, b) => {
    const fa = (a.fileAs || a.listLabel || "").toLowerCase();
    const fb = (b.fileAs || b.listLabel || "").toLowerCase();
    if (fa < fb) return -1;
    if (fa > fb) return 1;
    return Number(a.id) - Number(b.id);
  });
}

const cache = new Map<string, Promise<Contact[]>>();

async function loadRaw(file: string): Promise<Contact[]> {
  if (!cache.has(file)) {
    cache.set(
      file,
      fetch(`/data/${file}.json`)
        .then((r) => (r.ok ? r.json() : []))
        .then((rows: RawRow[]) => sortContacts(rows.map(makeContact)))
        .catch(() => [])
    );
  }
  return cache.get(file)!;
}

/* The real "Emailed Contacts" pack has ~9,948 rows (mostly auto-harvested
 * addresses, e.g. "-eml-davidjristau@icloud.com") — real data, but too much
 * to ship whole. We serve a genuine sorted prefix (first 600 real rows, same
 * order the UI sorts by) plus the true total count from data/contacts.js, so
 * the count line and "N of 9,948 contacts" pagination text are both accurate
 * even though the full tail isn't fetched. */
export type ContactList = { rows: Contact[]; total: number };

async function loadEmailedSample(): Promise<ContactList> {
  const key = "emailed";
  if (!cache.has(key)) {
    cache.set(
      key,
      fetch("/data/emailed-sample.json")
        .then((r) => (r.ok ? r.json() : []))
        .then((rows: RawRow[]) => sortContacts(rows.map(makeContact)))
        .catch(() => [])
    );
  }
  const rows = await cache.get(key)!;
  const meta = await fetch("/data/emailed-meta.json")
    .then((r) => (r.ok ? r.json() : { total: rows.length }))
    .catch(() => ({ total: rows.length }));
  return { rows, total: meta.total ?? rows.length };
}

export const CONTACT_FOLDERS = [
  { id: "7", label: "Contacts", icon: "contacts" as const },
  { id: "258", label: "addressbook", icon: "contacts" as const },
  { id: "257", label: "RecentAddresses", icon: "recent" as const },
  { id: "-18", label: "Distribution Lists", icon: "folder" as const },
  { id: "13", label: "Emailed Contacts", icon: "personCard" as const },
  { id: "3", label: "Trash", icon: "trash" as const },
];

export async function loadContactList(folderId: string): Promise<ContactList> {
  switch (folderId) {
    case "7":
    case "258": {
      const rows = await loadRaw("contacts");
      return { rows, total: rows.length };
    }
    case "257": {
      const rows = await loadRaw("recent");
      return { rows, total: rows.length };
    }
    case "13":
      return loadEmailedSample();
    default:
      return { rows: [], total: 0 };
  }
}

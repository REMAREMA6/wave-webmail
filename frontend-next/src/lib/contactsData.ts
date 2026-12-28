export type Contact = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  notes: string;
  folder: "contacts" | "recent" | "emailed" | "trash";
  tags: string[];
};

export const CONTACT_FOLDERS = [
  { id: "contacts", label: "Contacts", icon: "contacts" },
  { id: "recent", label: "Recent Addresses", icon: "recent" },
  { id: "emailed", label: "Emailed Contacts", icon: "personCard" },
  { id: "trash", label: "Trash", icon: "trash" },
] as const;

export function contactName(c: Contact) {
  return `${c.firstName} ${c.lastName}`.trim() || c.email || "<No Name>";
}

/* Starting contacts, used until the list is first changed. Rows are [id, email, fullName, firstName, lastName]. */
type Row = [number, string, string, string, string];

export async function sampleContacts(): Promise<Contact[]> {
  const files = [["contacts", "contacts"], ["recent", "recent"], ["emailed-sample", "emailed"]] as const;
  const lists = await Promise.all(files.map(async ([file, folder]) => {
    const rows: Row[] = await fetch(`/data/${file}.json`).then((r) => r.json());
    return rows.map(([id, email, fullName, first, last]) => ({
      id: `${folder}-${id}`,
      firstName: first || fullName,
      lastName: last,
      email,
      phone: "",
      notes: "",
      folder,
      tags: [] as string[],
    }));
  }));
  return lists.flat();
}

/* Folder list and brand for the shell. Sample content only. */

export type Folder = {
  id: string;
  name: string;
  label: string;
  icon: "fInbox" | "fSent" | "fDraft" | "fJunk" | "fTrash" | "fArchive" | "fFolder" | "fJunkMail";
  total: number;
  unread: number;
  count: number;
  size: number;
};

export const CATALOG = {
  appName: "Larkfield Mail",
  brandText: "larkfield",
  user: { name: "Daniel Reed", email: "daniel.reed@larkfieldmail.com", login: "daniel.reed@larkfieldmail.com" },
  folders: [
    { id: "2", name: "Inbox", label: "Inbox", icon: "fInbox", total: 5, unread: 2, count: 2, size: 735400 },
    { id: "5", name: "Sent", label: "Sent", icon: "fSent", total: 3, unread: 0, count: 0, size: 16920 },
    { id: "6", name: "Drafts", label: "Drafts", icon: "fDraft", total: 1, unread: 0, count: 1, size: 6920 },
    { id: "4", name: "Junk", label: "Junk", icon: "fJunk", total: 1, unread: 1, count: 1, size: 7560 },
    { id: "3", name: "Trash", label: "Trash", icon: "fTrash", total: 1, unread: 0, count: 0, size: 8200 },
    { id: "148038", name: "Archive", label: "Archive", icon: "fArchive", total: 1, unread: 0, count: 0, size: 248840 },
    { id: "147614", name: "Clients", label: "Clients", icon: "fFolder", total: 1, unread: 0, count: 0, size: 9480 },
    { id: "259", name: "Newsletters", label: "Newsletters", icon: "fJunkMail", total: 1, unread: 0, count: 0, size: 10120 },
  ] as Folder[],
  searches: ["Unread", "With attachments"] as string[],
  tags: ["Client", "Follow up"] as string[],
};

export function folderById(id: string): Folder | undefined {
  return CATALOG.folders.find((f) => f.id === id);
}

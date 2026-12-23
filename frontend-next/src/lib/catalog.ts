/* Real folder/user/brand snapshot, ported verbatim from the original clone's
 * data/catalog.js. The message list/body packs that would normally back these
 * folders were never captured upstream either — the reference site itself
 * shows "No results found" in every folder, so this layer intentionally has
 * no message rows. */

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
  appName: "Wave Webmail",
  brandText: "astound wave",
  user: {
    name: "CATHERINE & ...Y SHUMWAY",
    email: "pazazz@wavecable.com",
    login: "pazazz@wavecable.com",
  },
  folders: [
    { id: "2", name: "Inbox", label: "Inbox", icon: "fInbox", total: 2, unread: 2, count: 2, size: 156145 },
    { id: "5", name: "Sent", label: "Sent", icon: "fSent", total: 201, unread: 0, count: 0, size: 1533678 },
    { id: "6", name: "Drafts", label: "Drafts", icon: "fDraft", total: 1, unread: 0, count: 1, size: 5424 },
    { id: "4", name: "Junk", label: "Junk", icon: "fJunk", total: 0, unread: 0, count: 0, size: 0 },
    { id: "3", name: "Trash", label: "Trash", icon: "fTrash", total: 128, unread: 0, count: 0, size: 1894514 },
    { id: "148038", name: "Archive", label: "Archive", icon: "fArchive", total: 0, unread: 0, count: 0, size: 0 },
    { id: "147614", name: "James Bark", label: "James Bark", icon: "fFolder", total: 0, unread: 0, count: 0, size: 0 },
    { id: "259", name: "junk mail", label: "junk mail", icon: "fJunkMail", total: 0, unread: 0, count: 0, size: 0 },
    { id: "148404", name: "New External Account 1", label: "New External Account 1", icon: "fFolder", total: 0, unread: 0, count: 0, size: 0 },
  ] as Folder[],
  searches: [] as string[],
  tags: [] as string[],
};

export function folderById(id: string): Folder | undefined {
  return CATALOG.folders.find((f) => f.id === id);
}

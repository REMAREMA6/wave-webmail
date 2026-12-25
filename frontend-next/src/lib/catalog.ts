/* Brand and folder list for the shell. The messages themselves come from Gmail. */

export type Folder = {
  id: string;
  label: string;
  icon: "mail" | "sent" | "draft" | "junk" | "trash" | "archive";
};

export const CATALOG = {
  appName: "Larkfield Mail",
  user: { name: "Daniel Reed" },
  folders: [
    { id: "inbox", label: "Inbox", icon: "mail" },
    { id: "sent", label: "Sent", icon: "sent" },
    { id: "drafts", label: "Drafts", icon: "draft" },
    { id: "junk", label: "Junk", icon: "junk" },
    { id: "trash", label: "Trash", icon: "trash" },
    { id: "archive", label: "Archive", icon: "archive" },
  ] as Folder[],
  searches: [
    { label: "Unread", q: "is:unread" },
    { label: "With attachments", q: "has:attachment" },
    { label: "Flagged", q: "is:starred" },
  ],
};

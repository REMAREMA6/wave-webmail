/* Placeholder data layer — stands in for the real backend (IMAP/SMTP) that will
 * replace this once the API is wired up. Shape mirrors the original Wave capture
 * (folder ids, message rows) so swapping this file out later is a small change. */

export type Folder = {
  id: string;
  label: string;
  icon: "mail" | "sent" | "draft" | "junk" | "trash" | "archive" | "folder";
  unread: number;
};

export type MessageRow = {
  id: string;
  folderId: string;
  subject: string;
  fragment: string;
  fromName: string;
  fromEmail: string;
  date: number;
  size: number;
  unread: boolean;
  flagged: boolean;
  attachment: boolean;
};

export const FOLDERS: Folder[] = [
  { id: "2", label: "Inbox", icon: "mail", unread: 2 },
  { id: "5", label: "Sent", icon: "sent", unread: 0 },
  { id: "6", label: "Drafts", icon: "draft", unread: 0 },
  { id: "4", label: "Junk", icon: "junk", unread: 0 },
  { id: "3", label: "Trash", icon: "trash", unread: 0 },
  { id: "148038", label: "Archive", icon: "archive", unread: 0 },
];

export const MESSAGES: MessageRow[] = [
  {
    id: "m1",
    folderId: "2",
    subject: "Welcome to your new mailbox",
    fragment: "This is a placeholder message until the real backend is wired up.",
    fromName: "Wave Webmail",
    fromEmail: "hello@example.com",
    date: Date.now() - 1000 * 60 * 60,
    size: 1820,
    unread: true,
    flagged: false,
    attachment: false,
  },
  {
    id: "m2",
    folderId: "2",
    subject: "Getting started with your account",
    fragment: "Here is what you can do once mail is connected.",
    fromName: "Setup Guide",
    fromEmail: "setup@example.com",
    date: Date.now() - 1000 * 60 * 60 * 26,
    size: 2210,
    unread: true,
    flagged: true,
    attachment: true,
  },
];

export function messagesForFolder(folderId: string): MessageRow[] {
  return MESSAGES.filter((m) => m.folderId === folderId);
}

export function folderById(id: string): Folder | undefined {
  return FOLDERS.find((f) => f.id === id);
}

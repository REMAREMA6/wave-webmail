"use client";

import { download } from "@/lib/api";
import { Icon } from "@/lib/icons";
import { addresses, displayName, type FullMessage } from "@/lib/mail";

/** Cleans up a raw header ("Ann Lee <ann@x.com>, bob@x.com") into a readable line,
    dropping stray quotes and only keeping the email when there's no separate name. */
function addressLine(header: string): string {
  if (!header) return "";
  return header
    .split(",")
    .map((part) => {
      const name = displayName(part);
      const email = addresses(part)[0] ?? "";
      return !email || name === email ? email || part.trim() : `${name} <${email}>`;
    })
    .join(", ");
}

export function ReadingPane({ message, status }: { message: FullMessage | null; status: string }) {
  if (!message) {
    return (
      <div className="reading-pane">
        <div className="reading-pane__empty">{status || "Select a message to read it."}</div>
      </div>
    );
  }
  return (
    <div className="reading-pane">
      <div className="msg-window" style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
        <div className="msg-header">
          <div>
            <div><strong>{message.subject}</strong></div>
            <div>From: {addressLine(message.from)}</div>
            <div>To: {addressLine(message.to)}</div>
            {message.cc && <div>Cc: {addressLine(message.cc)}</div>}
            {message.replyTo && message.replyTo !== message.from && <div>Reply-To: {addressLine(message.replyTo)}</div>}
            <div suppressHydrationWarning>{new Date(message.date).toLocaleString()}</div>
            {message.attachments.map((f) => (
              <button
                key={f.id} type="button" className="btn btn--small msg-file" title="Download"
                onClick={() =>
                  download(`/api/attachment?account=${message.accountId}&id=${message.id}&attachment=${encodeURIComponent(f.id)}`, f.name)
                    .catch((e) => window.alert((e as Error).message))}
              >
                <Icon name="paperclip" /> {f.name} ({Math.round(f.size / 1024) || 1} KB)
              </button>
            ))}
          </div>
        </div>
        <div className="msgview__scroll">
          <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{message.body}</p>
        </div>
      </div>
    </div>
  );
}

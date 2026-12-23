"use client";

import { MessageRow } from "@/lib/mockData";

export function ReadingPane({ message }: { message: MessageRow | null }) {
  if (!message) {
    return (
      <div className="reading-pane">
        <div className="reading-pane__empty">Select a message to read it.</div>
      </div>
    );
  }
  return (
    <div className="reading-pane">
      <div className="msg-window">
        <div className="msg-header">
          <div>
            <div><strong>{message.subject}</strong></div>
            <div>
              {message.fromName} &lt;{message.fromEmail}&gt;
            </div>
          </div>
        </div>
        <div className="msgview__scroll">
          <p style={{ whiteSpace: "pre-wrap" }}>{message.body}</p>
        </div>
      </div>
    </div>
  );
}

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
          <p>{message.fragment}</p>
          <p>Full message bodies will render here once the mail backend is connected.</p>
        </div>
      </div>
    </div>
  );
}

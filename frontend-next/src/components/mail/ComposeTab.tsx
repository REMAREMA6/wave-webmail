"use client";

import { Icon } from "@/lib/icons";

export function ComposeTab({ onClose, onSend }: { onClose: () => void; onSend: () => void }) {
  return (
    <div className="compose-tab">
      <div className="compose-tab__header">
        <h2>New Message</h2>
        <button className="tb-btn tb-btn--plain" onClick={onClose} aria-label="Close">
          <Icon name="close" />
        </button>
      </div>
      <form
        className="compose-tab__form"
        onSubmit={(e) => {
          e.preventDefault();
          onSend();
        }}
      >
        <label className="compose-field">
          To
          <input type="text" name="to" placeholder="recipient@example.com" />
        </label>
        <label className="compose-field">
          Subject
          <input type="text" name="subject" />
        </label>
        <textarea className="compose-tab__body" name="body" rows={12} />
        <div className="compose-tab__actions">
          <button type="submit" className="btn btn--primary">
            <Icon name="send" /> Send
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

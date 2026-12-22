"use client";

import { Icon } from "@/lib/icons";

export function MailToolbar({
  hasSelection,
  count,
  onReply,
  onReplyAll,
  onForward,
  onDelete,
}: {
  hasSelection: boolean;
  count: number;
  onReply: () => void;
  onReplyAll: () => void;
  onForward: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="toolbar" role="toolbar" aria-label="Message actions">
      <button className="tb-btn" disabled={!hasSelection} onClick={onReply} title="Reply to the sender [r]">
        <Icon name="reply" /> Reply
      </button>
      <button className="tb-btn" disabled={!hasSelection} onClick={onReplyAll} title="Reply to all [a]">
        <Icon name="replyAll" /> Reply to All
      </button>
      <button className="tb-btn" disabled={!hasSelection} onClick={onForward} title="Forward [f]">
        <Icon name="forward" /> Forward
      </button>
      <span className="tb-sep" />
      <button className="tb-btn" disabled={!hasSelection} onClick={onDelete} title="Delete [Del]">
        <Icon name="trash" /> Delete
      </button>
      <span className="tb-spacer" />
      <span className="toolbar__meta">{count} messages</span>
    </div>
  );
}

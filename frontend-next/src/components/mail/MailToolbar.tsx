"use client";

import { Icon } from "@/lib/icons";

export function MailToolbar({
  hasSelection,
  isDrafts,
  count,
  onReply,
  onReplyAll,
  onForward,
  onDelete,
}: {
  hasSelection: boolean;
  isDrafts: boolean;
  count: number;
  onReply: () => void;
  onReplyAll: () => void;
  onForward: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="toolbar" role="toolbar" aria-label="Message actions">
      {isDrafts && (
        <>
          <button className="tb-btn" disabled={!hasSelection} title="Edit the selected message">
            <Icon name="edit" /> Edit
          </button>
          <span className="tb-sep" />
        </>
      )}
      <button className="tb-btn" disabled={!hasSelection} onClick={onReply} title="Reply to the sender of the selected message [r]">
        <Icon name="reply" /> Reply
      </button>
      <button className="tb-btn" disabled={!hasSelection} onClick={onReplyAll} title="Reply to all recipients of the selected message [a]">
        <Icon name="replyAll" /> Reply to All
      </button>
      <button className="tb-btn" disabled={!hasSelection} onClick={onForward} title="Forward the selected message [f]">
        <Icon name="forward" /> Forward
      </button>
      <span className="tb-sep" />
      <button className="tb-btn" disabled={!hasSelection} onClick={onDelete} title="Delete the selected message [Del]">
        <Icon name="trash" /> Delete
      </button>
      <button className="tb-btn" disabled={!hasSelection} title="Move the selected message(s) to Junk [ms]">
        <Icon name="junk" /> Spam
      </button>
      <span className="tb-sep" />
      <button className="tb-btn tb-btn--icon" disabled={!hasSelection} title="Move selected item(s)" aria-haspopup="true">
        <Icon name="move" /> <span className="caret">▾</span>
      </button>
      <button className="tb-btn tb-btn--icon" disabled={!hasSelection} title="Tag selected item(s)" aria-haspopup="true">
        <Icon name="tag" /> <span className="caret">▾</span>
      </button>
      <span className="tb-sep" />
      <button className="tb-btn" disabled={!hasSelection} title="Actions" aria-haspopup="true">
        Actions<span className="caret">▾</span>
      </button>
      <span className="tb-spacer" />
      <span className="toolbar__meta" data-role="meta">{count > 0 ? `${count} messages` : ""}</span>
      <button className="tb-btn tb-btn--plain" title="Scroll current message if possible, or go to next unread message [Space]">
        Read More
      </button>
      <button className="tb-btn tb-btn--plain" title="Change view options" aria-haspopup="true">
        View<Icon name="chevronDown" />
      </button>
    </div>
  );
}

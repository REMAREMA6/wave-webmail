"use client";

import { Icon } from "@/lib/icons";
import { Menu, MenuItem } from "../common/Menu";

export function MailToolbar({
  hasSelection, isDrafts, isJunk, isTrash, meta,
  onEdit, onReply, onReplyAll, onForward, onDelete, onSpam, onRestore, onReadMore,
  moveItems, tagMenu, actionItems, viewItems,
}: {
  hasSelection: boolean;
  isDrafts: boolean;
  isJunk: boolean;
  isTrash: boolean;
  meta: string;
  onEdit: () => void;
  onReply: () => void;
  onReplyAll: () => void;
  onForward: () => void;
  onDelete: () => void;
  onSpam: () => void;
  onRestore: () => void;
  onReadMore: () => void;
  moveItems: MenuItem[];
  tagMenu: MenuItem[];
  actionItems: MenuItem[];
  viewItems: MenuItem[];
}) {
  const off = !hasSelection;
  return (
    <div className="toolbar" role="toolbar" aria-label="Message actions">
      {isDrafts && (
        <>
          <button className="tb-btn" disabled={off} onClick={onEdit} title="Edit the selected message">
            <Icon name="edit" /> Edit
          </button>
          <span className="tb-sep" />
        </>
      )}
      <button className="tb-btn" disabled={off} onClick={onReply} title="Reply to the sender of the selected message [r]">
        <Icon name="reply" /> Reply
      </button>
      <button className="tb-btn" disabled={off} onClick={onReplyAll} title="Reply to all recipients of the selected message [a]">
        <Icon name="replyAll" /> Reply to All
      </button>
      <button className="tb-btn" disabled={off} onClick={onForward} title="Forward the selected message [f]">
        <Icon name="forward" /> Forward
      </button>
      <span className="tb-sep" />
      <button className="tb-btn" disabled={off} onClick={onDelete} title="Delete the selected message [Del]">
        <Icon name="trash" /> Delete
      </button>
      {isTrash ? (
        <button className="tb-btn" disabled={off} onClick={onRestore} title="Take the message out of Trash">Restore</button>
      ) : (
        <button className="tb-btn" disabled={off} onClick={onSpam} title={isJunk ? "This is not junk" : "Move to Junk"}>
          <Icon name="junk" /> {isJunk ? "Not Spam" : "Spam"}
        </button>
      )}
      <span className="tb-sep" />
      <Menu className="tb-btn tb-btn--icon" title="Move the selected message" disabled={off} items={moveItems}
        label={<><Icon name="move" /> <span className="caret">▾</span></>} />
      <Menu className="tb-btn tb-btn--icon" title="Tag the selected message" disabled={off} items={tagMenu}
        label={<><Icon name="tag" /> <span className="caret">▾</span></>} />
      <span className="tb-sep" />
      <Menu title="Actions" disabled={off} items={actionItems} label={<>Actions<span className="caret">▾</span></>} />
      <span className="tb-spacer" />
      <span className="toolbar__meta" data-role="meta">{meta}</span>
      <button className="tb-btn tb-btn--plain" onClick={onReadMore} title="Scroll the message, or go to the next unread one [Space]">
        Read More
      </button>
      <Menu className="tb-btn tb-btn--plain" title="Change view options" items={viewItems}
        label={<>View<Icon name="chevronDown" /></>} />
    </div>
  );
}

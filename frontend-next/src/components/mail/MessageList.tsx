"use client";

import { Icon } from "@/lib/icons";
import { displayName, Message } from "@/lib/mail";

function formatDate(ts: number) {
  return new Date(ts).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function MessageList({
  rows, selectedId, showRecipient, empty, onSelect, onFlag, onMore,
}: {
  rows: Message[];
  selectedId: string | null;
  showRecipient: boolean;
  empty: string;
  onSelect: (m: Message) => void;
  onFlag: (m: Message) => void;
  onMore?: () => void;
}) {
  return (
    <>
      <div className="list-header" role="row">
        <div className="c-ico" data-col="fg"><Icon name="flag" /></div>
        <div className="c-ico" data-col="pr" />
        <div className="c-ico" data-col="tg"><Icon name="tag" /></div>
        <div className="c-ico" data-col="rd"><Icon name="circle" /></div>
        <div className="c-ico" data-col="st"><Icon name="mail" /></div>
        <div className="c-from" data-col="fr">{showRecipient ? "To" : "From"}</div>
        <div className="c-ico" data-col="at"><Icon name="paperclip" /></div>
        <div className="c-subject" data-col="su">Subject</div>
        <div className="c-folder" data-col="fo">Account</div>
        <div className="c-size" data-col="sz">Size</div>
        <div className="c-date" data-col="dt">Received</div>
      </div>
      {rows.length === 0 ? (
        <div className="list-empty">{empty}</div>
      ) : (
        <div className="list-scroll" role="rowgroup">
          {rows.map((m) => (
            <div
              key={m.accountId + m.id}
              role="row"
              tabIndex={0}
              className={"msg-row" + (m.unread ? " unread" : "")}
              aria-selected={selectedId === m.id}
              onClick={() => onSelect(m)}
              onKeyDown={(e) => e.key === "Enter" && onSelect(m)}
            >
              <div className="c-ico c-ico--flag">
                <button type="button" aria-label={m.flagged ? "Remove flag" : "Flag"} title={m.flagged ? "Remove flag" : "Flag"}
                  style={{ width: 16, height: 16, opacity: m.flagged ? 1 : 0.35 }}
                  onClick={(e) => { e.stopPropagation(); onFlag(m); }}>
                  <Icon name="flag" />
                </button>
              </div>
              <div className="c-ico" />
              <div className="c-ico c-ico--tag">{m.labels.some((l) => l.startsWith("Label_")) ? <Icon name="tag" /> : null}</div>
              <div className="c-ico c-status"><span className="env"><Icon name={m.unread ? "circle" : "mailOpen"} /></span></div>
              <div className="c-ico" />
              <div className="c-from">{displayName(showRecipient ? m.to : m.from)}</div>
              <div className="c-ico att-icon">{m.attachment ? <Icon name="paperclip" /> : null}</div>
              <div className="c-subject">
                <span className="s">{m.subject}</span>
                <span className="snip"> — {m.snippet}</span>
              </div>
              <div className="c-folder" title={m.account}>{m.account.split("@")[0]}</div>
              <div className="c-size">{Math.round(m.size / 1024) || 1} KB</div>
              <div className="c-date" suppressHydrationWarning>{formatDate(m.date)}</div>
            </div>
          ))}
          {onMore && <button type="button" className="btn" style={{ margin: 8 }} onClick={onMore}>Load more</button>}
        </div>
      )}
    </>
  );
}

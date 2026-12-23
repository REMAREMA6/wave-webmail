"use client";

import { Icon } from "@/lib/icons";
import { MessageRow } from "@/lib/mockData";

function formatDate(ts: number) {
  return new Date(ts).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function MessageList({
  rows,
  selectedId,
  onSelect,
}: {
  rows: MessageRow[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <>
      <div className="list-header" role="row">
        <div className="c-ico" data-col="fg"><Icon name="flag" /></div>
        <div className="c-ico" data-col="pr" />
        <div className="c-ico" data-col="tg"><Icon name="tag" /></div>
        <div className="c-ico" data-col="rd"><Icon name="circle" /></div>
        <div className="c-ico" data-col="st"><Icon name="mail" /></div>
        <div className="c-from" data-col="fr">From</div>
        <div className="c-ico" data-col="at"><Icon name="paperclip" /></div>
        <div className="c-subject" data-col="su">Subject</div>
        <div className="c-folder" data-col="fo">Folder</div>
        <div className="c-size" data-col="sz">Size</div>
        <div className="c-date" data-col="dt">Received</div>
      </div>
      {rows.length === 0 ? (
        <div className="list-empty">No results found.</div>
      ) : (
        <div className="list-scroll" role="rowgroup">
          {rows.map((m) => (
            <div
              key={m.id}
              role="row"
              className={"msg-row" + (m.unread ? " unread" : "")}
              aria-selected={selectedId === m.id}
              onClick={() => onSelect(m.id)}
            >
              <div className="c-ico c-ico--flag">{m.flagged ? <Icon name="flag" /> : null}</div>
              <div className="c-ico" />
              <div className="c-ico" />
              <div className="c-ico c-status"><span className="env"><Icon name={m.unread ? "circle" : "mailOpen"} /></span></div>
              <div className="c-ico" />
              <div className="c-from">{m.fromName}</div>
              <div className="c-ico att-icon">{m.attachment ? <Icon name="paperclip" /> : null}</div>
              <div className="c-subject">
                <span className="s">{m.subject}</span>
                <span className="snip"> — {m.fragment}</span>
              </div>
              <div className="c-folder" />
              <div className="c-size">{Math.round(m.size / 1024) || 1} KB</div>
              <div className="c-date" suppressHydrationWarning>{formatDate(m.date)}</div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

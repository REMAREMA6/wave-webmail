"use client";

import { useState } from "react";
import { MailSidebar } from "./MailSidebar";
import { MailToolbar } from "./MailToolbar";
import { MessageList } from "./MessageList";
import { ReadingPane } from "./ReadingPane";
import { ComposeTab } from "./ComposeTab";
import { CATALOG } from "@/lib/catalog";

/* The reference clone never captured message list/body packs for any folder —
 * the live original itself shows "No results found." everywhere regardless of
 * folder message counts in the catalog. This mirrors that state rather than
 * inventing message content the reference doesn't have either. */
export function MailView() {
  const [folderId, setFolderId] = useState(CATALOG.folders[0].id);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);

  const rows: never[] = [];
  const selected = null;

  function selectFolder(id: string) {
    setFolderId(id);
    setSelectedId(null);
  }

  if (composing) {
    return <ComposeTab onClose={() => setComposing(false)} onSend={() => setComposing(false)} />;
  }

  return (
    <section className="appview" data-app="mail">
      <MailSidebar
        folders={CATALOG.folders}
        activeFolderId={folderId}
        onSelectFolder={selectFolder}
        onCompose={() => setComposing(true)}
      />
      <main className="main">
        <MailToolbar
          hasSelection={!!selected}
          isDrafts={folderId === "6"}
          count={rows.length}
          onReply={() => {}}
          onReplyAll={() => {}}
          onForward={() => {}}
          onDelete={() => {}}
        />
        <div className="mail-body">
          <div className="mail-workspace">
            <div className="list-pane">
              <MessageList rows={rows} selectedId={selectedId} onSelect={setSelectedId} />
            </div>
            <ReadingPane message={selected} />
          </div>
        </div>
      </main>
    </section>
  );
}

"use client";

import { useMemo, useState } from "react";
import { MailSidebar } from "./MailSidebar";
import { MailToolbar } from "./MailToolbar";
import { MessageList } from "./MessageList";
import { ReadingPane } from "./ReadingPane";
import { ComposeTab } from "./ComposeTab";
import { FOLDERS, messagesForFolder } from "@/lib/mockData";

export function MailView() {
  const [folderId, setFolderId] = useState(FOLDERS[0].id);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);

  const rows = useMemo(() => messagesForFolder(folderId), [folderId]);
  const selected = rows.find((r) => r.id === selectedId) || null;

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
        folders={FOLDERS}
        activeFolderId={folderId}
        onSelectFolder={selectFolder}
        onCompose={() => setComposing(true)}
      />
      <main className="main">
        <MailToolbar
          hasSelection={!!selected}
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

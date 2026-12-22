"use client";

import { useState } from "react";
import { TopBar } from "./TopBar";
import { AppTabs, AppName } from "./AppTabs";
import { MailView } from "./mail/MailView";
import { StubView } from "./StubView";

export function WebmailShell() {
  const [app, setApp] = useState<AppName>("mail");

  return (
    <>
      <TopBar userName="you@example.com" />
      <AppTabs active={app} onSelect={setApp} onRefresh={() => {}} />
      <div className="shell" id="shell">
        {app === "mail" && <MailView />}
        {app === "contacts" && <StubView title="Contacts" newLabel="New Contact" icon="contacts" />}
        {app === "calendar" && <StubView title="Calendar" newLabel="New Appointment" icon="calendar" />}
        {app === "tasks" && <StubView title="Tasks" newLabel="New Task" icon="task" />}
        {app === "prefs" && <StubView title="Preferences" newLabel="Preferences" icon="gear" />}
      </div>
    </>
  );
}

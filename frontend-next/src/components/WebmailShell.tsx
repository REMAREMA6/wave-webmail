"use client";

import { useState } from "react";
import { TopBar } from "./TopBar";
import { AppTabs, AppName } from "./AppTabs";
import { MailView } from "./mail/MailView";
import { ContactsView } from "./contacts/ContactsView";
import { CalendarView } from "./calendar/CalendarView";
import { TasksView } from "./tasks/TasksView";
import { StubView } from "./StubView";

export function WebmailShell() {
  const [app, setApp] = useState<AppName>("mail");

  return (
    <>
      <TopBar />
      <AppTabs active={app} onSelect={setApp} onRefresh={() => {}} />
      <div className="shell" id="shell">
        {app === "mail" && <MailView />}
        {app === "contacts" && <ContactsView />}
        {app === "calendar" && <CalendarView />}
        {app === "tasks" && <TasksView />}
        {app === "prefs" && <StubView title="Preferences" newLabel="Preferences" icon="gear" />}
      </div>
    </>
  );
}

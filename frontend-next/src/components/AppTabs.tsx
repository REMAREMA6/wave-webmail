"use client";

import { Icon } from "@/lib/icons";

export type AppName = "mail" | "contacts" | "calendar" | "tasks" | "prefs";

const TABS: { app: AppName; label: string; icon: string }[] = [
  { app: "mail", label: "Mail", icon: "mail" },
  { app: "contacts", label: "Contacts", icon: "contacts" },
  { app: "calendar", label: "Calendar", icon: "calendar" },
  { app: "tasks", label: "Tasks", icon: "task" },
  { app: "prefs", label: "Preferences", icon: "gear" },
];

export function AppTabs({
  active,
  onSelect,
  onRefresh,
}: {
  active: AppName;
  onSelect: (app: AppName) => void;
  onRefresh: () => void;
}) {
  return (
    <nav className="apptabs" aria-label="Applications">
      <div className="apptabs__list" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.app}
            type="button"
            className="apptab"
            role="tab"
            aria-selected={active === t.app}
            onClick={() => onSelect(t.app)}
          >
            <span className="apptab__icon"><Icon name={t.icon} /></span>
            <span>{t.label}</span>
          </button>
        ))}
      </div>
      <button
        className="apptabs__refresh"
        title="Update my current view"
        aria-label="Update my current view"
        onClick={onRefresh}
      >
        <Icon name="refresh" />
      </button>
    </nav>
  );
}

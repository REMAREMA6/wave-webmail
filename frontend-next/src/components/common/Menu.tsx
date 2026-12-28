"use client";

import { useState } from "react";

export type MenuItem = { label: string; onClick: () => void; checked?: boolean; disabled?: boolean };

/** A button that opens a small list of choices under itself. */
export function Menu({
  label, title, items, className = "tb-btn", disabled, header,
}: {
  label: React.ReactNode;
  title: string;
  items: MenuItem[];
  className?: string;
  disabled?: boolean;
  header?: string;
}) {
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  return (
    <>
      <button
        type="button" className={className} title={title} aria-label={title} aria-haspopup="true"
        aria-expanded={!!at} disabled={disabled}
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setAt({ top: box.bottom, left: Math.max(4, Math.min(box.left, window.innerWidth - 210)) });
        }}
      >
        {label}
      </button>
      {at && (
        <div style={{ position: "fixed", inset: 0, zIndex: 80 }} onClick={() => setAt(null)}>
          <div className="menu" role="menu" style={{ position: "absolute", ...at, maxHeight: "60vh", overflowY: "auto" }}>
            {header && <div className="menu__header">{header}</div>}
            {items.map((item) => (
              <button
                key={item.label} type="button" role="menuitem" disabled={item.disabled}
                className={"menu__item" + (item.checked ? " is-checked" : "")} onClick={item.onClick}
              >
                <span className="menu__label">{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/** Menu entries that put a tag on, or take it off, the selected item. */
export function tagItems(all: string[], mine: string[], toggle: (tag: string) => void): MenuItem[] {
  return [
    ...all.map((t) => ({ label: t, checked: mine.includes(t), onClick: () => toggle(t) })),
    {
      label: "New tag…",
      onClick: () => {
        const name = window.prompt("Tag name")?.trim();
        if (name && !mine.includes(name)) toggle(name);
      },
    },
  ];
}

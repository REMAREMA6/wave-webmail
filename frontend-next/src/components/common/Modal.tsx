"use client";

import { useEffect, useRef } from "react";

export type ModalButton = {
  label: string;
  primary?: boolean;
  /** Return false (or undefined) to keep the dialog open; return/resolve true-ish (any other value) to close it. */
  onClick?: () => boolean | void;
};

export function Modal({
  title,
  onClose,
  buttons,
  children,
  initialFocusRef,
}: {
  title: string;
  onClose: () => void;
  buttons: ModalButton[];
  children: React.ReactNode;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
}) {
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialFocusRef?.current) initialFocusRef.current.focus();
  }, [initialFocusRef]);

  useEffect(() => {
    function onKey(ev: KeyboardEvent) {
      if (ev.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="modal"
      onMouseDown={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <div className="modal__card" ref={cardRef}>
        <div className="modal__head">
          <div className="modal__title">{title}</div>
          <button type="button" className="modal__close" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="modal__body">{children}</div>
        <div className="modal__foot">
          {buttons.map((b) => (
            <button
              key={b.label}
              type="button"
              className={"btn" + (b.primary ? " btn--primary" : "")}
              onClick={() => {
                const result = b.onClick ? b.onClick() : true;
                if (result !== false) onClose();
              }}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

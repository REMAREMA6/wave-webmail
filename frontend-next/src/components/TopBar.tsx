"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/lib/icons";
import { CATALOG } from "@/lib/catalog";
import { call, setPassword } from "@/lib/api";
import { Menu } from "./common/Menu";
import { Modal } from "./common/Modal";

const SERVER_COOKIE = "backend-server";

function getServer(): "1" | "2" {
  if (typeof document === "undefined") return "1";
  const match = document.cookie.match(/(?:^|;\s*)backend-server=([^;]*)/);
  return match?.[1] === "2" ? "2" : "1";
}

function setServer(value: "1" | "2") {
  document.cookie = `${SERVER_COOKIE}=${value}; path=/; max-age=31536000; SameSite=Lax`;
  window.location.reload();
}

export function TopBar({
  onHome, onSearch, onSignOut,
}: {
  onHome: () => void;
  onSearch: (where: "mail" | "contacts", text: string) => void;
  onSignOut: () => void;
}) {
  const [dialog, setDialog] = useState<"password" | "help" | null>(null);
  const [where, setWhere] = useState<"mail" | "contacts">("mail");
  const [error, setError] = useState("");
  const [server, setServerState] = useState<"1" | "2">("1");

  useEffect(() => { setServerState(getServer()); }, []);

  async function changePassword(form: HTMLFormElement) {
    const data = new FormData(form);
    const next = String(data.get("next"));
    setError("");
    if (next !== String(data.get("again"))) return setError("The two passwords are not the same.");
    try {
      await call("/api/password", { next });
      setPassword(next);
      setDialog(null);
      window.alert("Password changed.");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <header className="topbar">
      <nav className="toplinks" aria-label="Account links">
        <button type="button" onClick={() => { setError(""); setDialog("password"); }}>Change Password</button>
        <button type="button" onClick={() => setDialog("help")}>Help</button>
        <Menu
          title="Switch mail server"
          label={<span aria-hidden="true">&middot;{server}</span>}
          items={[
            { label: "Server 1", checked: server === "1", onClick: () => setServer("1") },
            { label: "Server 2", checked: server === "2", onClick: () => setServer("2") },
          ]}
        />
        <button type="button" onClick={onSignOut}>Sign Out</button>
      </nav>
      <div className="topbar__main">
        <button type="button" className="topbar__logo" onClick={onHome} aria-label="Larkfield Mail home">
          <img src="/assets/larkfield-logo.svg" alt="Larkfield Mail" width={193} height={64} />
        </button>
        <form
          className="searchbar" role="search"
          onSubmit={(e) => {
            e.preventDefault();
            onSearch(where, String(new FormData(e.currentTarget).get("q")).trim());
          }}
        >
          <Menu
            className="searchbar__menu" title="Choose what to search"
            label={
              <>
                <span className="searchbar__menu-label">{where === "mail" ? "Mail" : "Contacts"}</span>
                <span className="searchbar__menu-icon"><Icon name="search" /></span>
                <span className="searchbar__menu-arrow"><Icon name="chevronDown" /></span>
              </>
            }
            items={[
              { label: "Mail", checked: where === "mail", onClick: () => setWhere("mail") },
              { label: "Contacts", checked: where === "contacts", onClick: () => setWhere("contacts") },
            ]}
          />
          <input name="q" type="search" placeholder="Search" aria-label="Search" autoComplete="off" />
          <button className="searchbar__btn" type="submit" title="Search" aria-label="Search">
            <Icon name="search" />
          </button>
        </form>
        <div className="topbar__user">
          <span className="topbar__account" title="Account">
            <span>{CATALOG.user.name}</span>
          </span>
        </div>
      </div>

      {dialog === "password" && (
        <Modal
          title="Change Password" onClose={() => setDialog(null)}
          buttons={[
            { label: "Cancel" },
            {
              label: "Save", primary: true,
              onClick: () => {
                void changePassword(document.getElementById("password-form") as HTMLFormElement);
                return false;
              },
            },
          ]}
        >
          <form id="password-form" className="compose-tab__form" onSubmit={(e) => e.preventDefault()}>
            {error && <p role="alert" className="compose-tab__error">{error}</p>}
            <label className="compose-field">New password<input type="password" name="next" autoComplete="new-password" /></label>
            <label className="compose-field">New password again<input type="password" name="again" autoComplete="new-password" /></label>
          </form>
        </Modal>
      )}
      {dialog === "help" && (
        <Modal title="Help" onClose={() => setDialog(null)} buttons={[{ label: "Close", primary: true }]}>
          <p><b>New Message</b> sends a separate email to each address in the To box. The accounts take turns unless you pick one.</p>
          <p><b>Reply, Reply to All and Forward</b> send from the account that received the message.</p>
          <p><b>Delete</b> moves mail to Trash. Deleting from Drafts removes the draft for good.</p>
          <p><b>Search</b> accepts Gmail searches, for example <i>from:ann</i> or <i>has:attachment</i>.</p>
          <p><b>Keys:</b> C new message, R reply, A reply to all, F forward, Del delete, / search, G then M, A, C, T or P to change screen.</p>
        </Modal>
      )}
    </header>
  );
}

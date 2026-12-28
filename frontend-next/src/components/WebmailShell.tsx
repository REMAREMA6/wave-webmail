"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { TopBar } from "./TopBar";
import { AppTabs, AppName } from "./AppTabs";
import { MailView } from "./mail/MailView";
import { ContactsView } from "./contacts/ContactsView";
import { CalendarView } from "./calendar/CalendarView";
import { TasksView } from "./tasks/TasksView";
import { PreferencesView } from "./preferences/PreferencesView";
import { call, getPassword, setPassword } from "@/lib/api";
import { getServer, setServer } from "@/lib/server";
import { Menu } from "./common/Menu";

const GO: Record<string, AppName> = { m: "mail", a: "contacts", c: "calendar", t: "tasks", p: "prefs" };

export function WebmailShell() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [app, setApp] = useState<AppName>("mail");
  const [refresh, setRefresh] = useState(0);
  const [search, setSearch] = useState("");
  const [composeTo, setComposeTo] = useState<string | null>(null);
  const waiting = useRef(false);

  const signIn = useCallback(async (password: string) => {
    setPassword(password);
    await call("/api/accounts");
    setSignedIn(true);
  }, []);

  useEffect(() => {
    const saved = getPassword();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!saved) setSignedIn(false);
    else signIn(saved).catch(() => setSignedIn(false));
    const out = () => { setPassword(""); setSignedIn(false); };
    window.addEventListener("signed-out", out);
    return () => window.removeEventListener("signed-out", out);
  }, [signIn]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input, textarea, select");
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (waiting.current) {
        waiting.current = false;
        if (GO[key]) setApp(GO[key]);
      } else if (key === "g") waiting.current = true;
      else if (key === "/") {
        e.preventDefault();
        document.querySelector<HTMLInputElement>(".searchbar input")?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  if (signedIn === null) return <p style={{ padding: 24 }}>Opening Larkfield Mail… The first visit can take a minute.</p>;
  if (!signedIn) return <SignIn onSignIn={signIn} />;

  return (
    <>
      <TopBar
        onHome={() => { setApp("mail"); setSearch(""); setRefresh((n) => n + 1); }}
        onSearch={(where, text) => { setSearch(text); setApp(where); }}
        onSignOut={() => { setPassword(""); setSignedIn(false); }}
      />
      <AppTabs active={app} onSelect={(a) => { setApp(a); setSearch(""); }} onRefresh={() => setRefresh((n) => n + 1)} />
      <div className="shell" id="shell" key={refresh}>
        {app === "mail" && (
          <MailView search={search} composeTo={composeTo} onComposed={() => setComposeTo(null)} onClearSearch={() => setSearch("")} />
        )}
        {app === "contacts" && (
          <ContactsView search={search} onEmail={(email) => { setComposeTo(email); setApp("mail"); }} />
        )}
        {app === "calendar" && <CalendarView />}
        {app === "tasks" && <TasksView />}
        {app === "prefs" && <PreferencesView />}
      </div>
    </>
  );
}

function SignIn({ onSignIn }: { onSignIn: (password: string) => Promise<void> }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [server, setServerState] = useState<"1" | "2">("1");

  useEffect(() => { setServerState(getServer()); }, []);

  return (
    <form
      className="compose-tab__form"
      style={{ maxWidth: 320, margin: "12vh auto", padding: 16 }}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          await onSignIn(String(new FormData(e.currentTarget).get("password")));
        } catch (err) {
          setPassword("");
          setError((err as Error).message);
        }
        setBusy(false);
      }}
    >
      <img src="/assets/larkfield-logo.svg" alt="Larkfield Mail" width={193} height={64} />
      {error && <p role="alert" className="compose-tab__error">{error}</p>}
      <label className="compose-field">
        Password
        <input type="password" name="password" autoComplete="current-password" required />
      </label>
      <div className="compose-tab__actions" style={{ alignItems: "center", gap: 8 }}>
        <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? "Signing in…" : "Sign In"}</button>
        <Menu
          title="Switch mail server"
          label={<span aria-hidden="true" style={{ opacity: 0.6, fontSize: 12 }}>&middot;{server}</span>}
          items={[
            { label: "Server 1", checked: server === "1", onClick: () => setServer("1") },
            { label: "Server 2", checked: server === "2", onClick: () => setServer("2") },
          ]}
        />
      </div>
    </form>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { TopBar } from "./TopBar";
import { AppTabs, AppName } from "./AppTabs";
import { MailView } from "./mail/MailView";
import { ContactsView } from "./contacts/ContactsView";
import { CalendarView } from "./calendar/CalendarView";
import { TasksView } from "./tasks/TasksView";
import { PreferencesView } from "./preferences/PreferencesView";
import { call, getSession, setSession } from "@/lib/api";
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

  const [username, setUsername] = useState("");
  const [recovery, setRecovery] = useState("");

  const resume = useCallback(async () => {
    const me = await call<{ username: string }>("/api/me");
    setUsername(me.username);
    setSignedIn(true);
  }, []);

  // A recovery link carries its token after the #. Take it out of the address bar once read.
  useEffect(() => {
    const read = () => {
      const token = /^#recover=([\w-]+)$/.exec(window.location.hash)?.[1];
      if (!token) return;
      setRecovery(token);
      window.history.replaceState(null, "", window.location.pathname);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  const signIn = useCallback(async (mode: Mode, name: string, password: string) => {
    const made = await call<{ token: string }>(`/api/${mode}`, { username: name, password, token: recovery || undefined });
    setSession(made.token);
    setRecovery("");
    setApp("mail");
    setSearch("");
    await resume();
  }, [resume, recovery]);

  const signOut = useCallback(() => {
    setSession("");
    // The next person on this browser must not see the last sender details.
    try { localStorage.removeItem("lf-compose-last-sender"); } catch {}
    setSignedIn(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!getSession()) setSignedIn(false);
    else resume().catch(() => setSignedIn(false));
    window.addEventListener("signed-out", signOut);
    return () => window.removeEventListener("signed-out", signOut);
  }, [resume, signOut]);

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

  if (recovery) return <SignIn recovering onSignIn={signIn} onCancel={() => setRecovery("")} />;
  if (signedIn === null) return <p style={{ padding: 24 }}>Opening Larkfield Mail… The first visit can take a minute.</p>;
  if (!signedIn) return <SignIn onSignIn={signIn} />;

  return (
    <>
      <TopBar
        onHome={() => { setApp("mail"); setSearch(""); setRefresh((n) => n + 1); }}
        onSearch={(where, text) => { setSearch(text); setApp(where); }}
        username={username}
        onSignOut={signOut}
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

type Mode = "login" | "signup" | "recover";

function SignIn({ onSignIn, recovering = false, onCancel }: {
  onSignIn: (mode: Mode, username: string, password: string) => Promise<void>;
  recovering?: boolean;
  onCancel?: () => void;
}) {
  const [picked, setMode] = useState<"login" | "signup">("login");
  const [forgot, setForgot] = useState(false);
  const mode: Mode = recovering ? "recover" : picked;
  const signup = mode === "signup";
  const choosing = signup || recovering;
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
        const data = new FormData(e.currentTarget);
        const password = String(data.get("password"));
        setError("");
        if (choosing && password !== String(data.get("again"))) return setError("The two passwords are not the same.");
        setBusy(true);
        try {
          await onSignIn(mode, String(data.get("username")), password);
        } catch (err) {
          setError((err as Error).message);
        }
        setBusy(false);
      }}
    >
      <img src="/assets/larkfield-logo.svg" alt="Larkfield Mail" width={193} height={64} />
      <h1 style={{ fontSize: 18 }}>{recovering ? "Set a new password" : signup ? "Create your account" : "Sign in"}</h1>
      {error && <p role="alert" className="compose-tab__error">{error}</p>}
      <label className="compose-field">
        Username
        <input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required />
      </label>
      <label className="compose-field">
        {recovering ? "New password" : "Password"}
        <input type="password" name="password" autoComplete={choosing ? "new-password" : "current-password"} minLength={choosing ? 8 : undefined} required />
      </label>
      {choosing && (
        <label className="compose-field">
          Password again
          <input type="password" name="again" autoComplete="new-password" required />
        </label>
      )}
      <div className="compose-tab__actions" style={{ alignItems: "center", gap: 8 }}>
        <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? "Please wait…" : recovering ? "Save password" : signup ? "Sign Up" : "Sign In"}</button>
        {recovering ? (
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        ) : (
          <button type="button" className="btn" onClick={() => { setMode(signup ? "login" : "signup"); setError(""); setForgot(false); }}>
            {signup ? "I have an account" : "Create account"}
          </button>
        )}
        <Menu
          title="Switch mail server"
          label={<span aria-hidden="true" style={{ opacity: 0.6, fontSize: 12 }}>&middot;{server}</span>}
          items={[
            { label: "Server 1", checked: server === "1", onClick: () => setServer("1") },
            { label: "Server 2", checked: server === "2", onClick: () => setServer("2") },
          ]}
        />
      </div>
      {mode === "login" && (
        <>
          <button type="button" className="btn" style={{ marginTop: 8 }} aria-expanded={forgot} onClick={() => setForgot(!forgot)}>Forgot password?</button>
          {forgot && <p>Ask the person who set up this mail for a recovery link, then open it.</p>}
        </>
      )}
    </form>
  );
}

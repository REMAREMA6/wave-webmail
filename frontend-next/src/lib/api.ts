"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const KEY = "session";

export function getSession() {
  try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; }
}
export function setSession(value: string) {
  try {
    if (value) localStorage.setItem(KEY, value);
    else localStorage.removeItem(KEY);
  } catch {}
}

async function request(path: string, method: string, body?: unknown) {
  const res = await fetch(path, {
    method,
    headers: { "x-session": getSession(), "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401 && path !== "/api/login") window.dispatchEvent(new Event("signed-out"));
  return res;
}

const SLEEPING = "The back office is not answering. It may be waking up: try again in a minute.";

export async function call<T>(path: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<T> {
  const res = await request(path, method, body);
  const data = await res.json().catch(() => null);
  if (!res.ok || data === null) throw new Error(data?.error ?? SLEEPING);
  return data as T;
}

export async function download(path: string, name: string) {
  const res = await request(path, "GET");
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? SLEEPING);
  saveFile(name, await res.blob());
}

export function saveFile(name: string, blob: Blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/* Writes to one document go out one after another, so an older save never lands last. */
const queue = new Map<string, Promise<unknown>>();

/** A list or settings object kept in the database. `seed` is used until it is first saved. */
export function useDoc<T>(key: "contacts" | "events" | "tasks" | "prefs" | "templates", seed: () => T | Promise<T>) {
  const [value, setValue] = useState<T | null>(null);
  const [error, setError] = useState("");
  const current = useRef<T | null>(null);

  useEffect(() => {
    let cancelled = false;
    call<{ value: T | null }>(`/api/data/${key}`)
      .then(async ({ value: stored }) => {
        const loaded = stored ?? (await seed());
        if (cancelled) return;
        current.current = loaded;
        setValue(loaded);
      })
      .catch((e) => !cancelled && setError((e as Error).message));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const save = useCallback((next: T | ((old: T) => T)) => {
    if (current.current === null) return;
    const updated = typeof next === "function" ? (next as (old: T) => T)(current.current) : next;
    current.current = updated;
    setValue(updated);
    const write = (queue.get(key) ?? Promise.resolve())
      .then(() => call(`/api/data/${key}`, { value: updated }, "PUT"))
      .catch((e) => window.alert("Not saved: " + (e as Error).message));
    queue.set(key, write);
  }, [key]);

  return [value, save, error] as const;
}

export type Prefs = { signature: string; pageSize: string; markRead: boolean; confirmDelete: boolean };
export const defaultPrefs = (): Prefs => ({ signature: "", pageSize: "25", markRead: true, confirmDelete: false });

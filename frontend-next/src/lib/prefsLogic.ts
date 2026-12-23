// Types + pure helpers ported from js/preferences.js. Real default data comes
// from data/prefs.js (captured live) via /data/prefs.json; no values here are
// invented. The signature/identity text captured upstream is itself a scam
// template that was present in the real account — ported verbatim, not
// authored here, same as the rest of the captured data.

export type Identity = {
  name: string;
  id: string;
  _attrs: Record<string, string>;
};
export type SignatureContent = { type: string; _content: string };
export type Signature = { name: string; id: string; content: SignatureContent[] };
export type FilterRule = { name: string; cond: string; text: string; action: string; folder: string; active: boolean };

export type PrefsData = {
  attrs: Record<string, string>;
  signatures: Signature[];
  identities: Identity[];
  filters: FilterRule[];
};

export type WorkingPrefs = {
  attrs: Record<string, string>;
  signatures: Signature[];
  identities: Identity[];
  filterRules: FilterRule[];
  trusted: string[];
  junkBlock: string[];
  junkAllow: string[];
  account: { name: string; email: string };
};

export function clone<T>(o: T): T { return JSON.parse(JSON.stringify(o)); }

export function truthy(v: string | undefined | null): boolean {
  return /^(true|1|yes|on|html)$/i.test(String(v == null ? "" : v));
}

export function makeWorking(data: PrefsData): WorkingPrefs {
  const attrs = clone(data.attrs || {});
  const signatures = clone(data.signatures || []);
  if (!signatures.length) signatures.push({ name: "Signature", id: "sig-1", content: [{ type: "text/plain", _content: "" }] });
  signatures.forEach((s) => {
    if (!s.content || !s.content.length) s.content = [{ type: "text/plain", _content: "" }];
    if (s.content[0]._content === undefined) s.content[0]._content = "";
  });
  const identities = clone(data.identities || []);
  const ident = identities.find((i) => i.name === "DEFAULT" || i._attrs?.zimbraPrefIdentityName === "DEFAULT") || identities[0];
  const email = ident?._attrs?.zimbraPrefFromAddress || "";
  const accountName = ident?._attrs?.zimbraPrefFromDisplay || ident?._attrs?.zimbraPrefIdentityName || ident?.name || "Primary Account";
  return {
    attrs,
    signatures,
    identities,
    filterRules: clone(data.filters || []),
    trusted: String(attrs.zimbraPrefMailTrustedSenderList || "").split(/[,\n]+/).map((x) => x.trim()).filter(Boolean),
    junkBlock: String(attrs.zimbraPrefJunkBlockList || "").split(/[,\n]+/).map((x) => x.trim()).filter(Boolean),
    junkAllow: String(attrs.zimbraPrefJunkAllowList || "").split(/[,\n]+/).map((x) => x.trim()).filter(Boolean),
    account: { name: accountName, email },
  };
}

export function primaryIdentity(w: WorkingPrefs): Identity {
  const ids = w.identities || [];
  return ids.find((i) => i.name === "DEFAULT" || i._attrs?.zimbraPrefIdentityName === "DEFAULT") || ids[0] || { name: "", id: "", _attrs: {} };
}
export function identityLabel(w: WorkingPrefs, ident: Identity): string {
  if (ident === primaryIdentity(w)) return w.account.name || "";
  return ident.name || ident._attrs?.zimbraPrefIdentityName || "";
}

export const TABS = [
  { key: "GENERAL", label: "General" },
  { key: "ACCOUNTS", label: "Accounts" },
  { key: "MAIL", label: "Mail" },
  { key: "FILTERS", label: "Filters" },
  { key: "SIGNATURES", label: "Signatures" },
  { key: "OUTOFOFFICE", label: "Out of Office" },
  { key: "TRUSTED_ADDR", label: "Trusted Addresses" },
  { key: "CONTACTS", label: "Contacts" },
  { key: "CALENDAR", label: "Calendar" },
  { key: "SHARING", label: "Sharing" },
  { key: "NOTIFICATIONS", label: "Notifications" },
  { key: "IMPORT_EXPORT", label: "Import / Export" },
  { key: "SHORTCUTS", label: "Shortcuts" },
  { key: "PREF_ZIMLETS", label: "Webapps" },
] as const;
export type TabKey = (typeof TABS)[number]["key"];

export type ShortcutGroup = { title: string; rows: { key: string; desc: string }[] };

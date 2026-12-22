"use client";

import { createElement, useEffect, useRef, useState } from "react";
import { Modal } from "../common/Modal";
import {
  FilterRule, Identity, PrefsData, ShortcutGroup, TABS, TabKey, WorkingPrefs,
  clone, identityLabel, makeWorking, primaryIdentity, truthy,
} from "@/lib/prefsLogic";
import { Chk, Group, Note, Num, RadioGroup, Row, Sel, TextArea, Txt } from "./fields";

export function PreferencesView() {
  const [data, setData] = useState<PrefsData | null>(null);
  const [shortcuts, setShortcuts] = useState<ShortcutGroup[]>([]);
  const [saved, setSaved] = useState<WorkingPrefs | null>(null);
  const [working, setWorking] = useState<WorkingPrefs | null>(null);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<TabKey>("GENERAL");
  const [selectedSig, setSelectedSig] = useState(0);
  const [selectedFilter, setSelectedFilter] = useState(-1);
  const [filterDialog, setFilterDialog] = useState<{ idx: number } | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/data/prefs.json").then((r) => r.json()) as Promise<PrefsData>,
      fetch("/data/shortcuts.json").then((r) => r.json()) as Promise<ShortcutGroup[]>,
    ]).then(([prefs, sc]) => {
      const w = makeWorking(prefs);
      setData(prefs);
      setSaved(clone(w));
      setWorking(w);
      setShortcuts(sc);
    });
  }, []);

  if (!working || !saved) {
    return (
      <section className="appview" data-app="prefs">
        <div className="prefs"><div className="prefs__pane">Loading preferences\u2026</div></div>
      </section>
    );
  }

  function setAttr(key: string, value: string) {
    setWorking((w) => (w ? { ...w, attrs: { ...w.attrs, [key]: value } } : w));
    setDirty(true);
  }
  function cur(key: string, def = ""): string {
    const v = working!.attrs[key];
    return v === undefined || v === null ? def : String(v);
  }
  function save() {
    setSaved(clone(working!));
    setDirty(false);
  }
  function cancelChanges() {
    setWorking(clone(saved));
    setDirty(false);
  }
  function undo() {
    setWorking(clone(saved));
    setDirty(false);
  }

  const tabLabel = TABS.find((t) => t.key === tab)?.label || "General";

  return (
    <section className="appview" data-app="prefs">
      <div className="prefs">
        <div className="prefs__toolbar">
          <button type="button" className="btn" disabled={!dirty} onClick={undo}>Undo Changes</button>
          <button type="button" className="btn btn--primary" disabled={!dirty} onClick={save}>Save</button>
          <button type="button" className="btn" disabled={!dirty} onClick={cancelChanges}>Cancel</button>
          <span className="prefs__toolbar-spacer" />
          <span className="prefs__toolbar-title">{tabLabel}</span>
        </div>
        <div className="prefs__tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.key} type="button" className="prefs-tab" role="tab" aria-selected={tab === t.key}
              onClick={() => { setTab(t.key); setSelectedFilter(-1); }}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="prefs__pane">
          {tab === "GENERAL" && <GeneralPane cur={cur} setAttr={setAttr} />}
          {tab === "ACCOUNTS" && <AccountsPane w={working} setW={setWorking} setDirty={setDirty} />}
          {tab === "MAIL" && <MailPane cur={cur} setAttr={setAttr} w={working} setW={setWorking} setDirty={setDirty} />}
          {tab === "FILTERS" && (
            <FiltersPane w={working} selectedFilter={selectedFilter} setSelectedFilter={setSelectedFilter}
              onCreate={() => setFilterDialog({ idx: -1 })}
              onEdit={() => selectedFilter >= 0 && setFilterDialog({ idx: selectedFilter })}
              onDelete={() => {
                if (selectedFilter < 0) return;
                setWorking((w) => w ? { ...w, filterRules: w.filterRules.filter((_, i) => i !== selectedFilter) } : w);
                setSelectedFilter(-1); setDirty(true);
              }}
              onMove={(dir) => {
                setWorking((w) => {
                  if (!w) return w;
                  const i = selectedFilter, j = i + dir;
                  if (i < 0 || j < 0 || j >= w.filterRules.length) return w;
                  const rules = w.filterRules.slice();
                  [rules[i], rules[j]] = [rules[j], rules[i]];
                  setSelectedFilter(j);
                  return { ...w, filterRules: rules };
                });
                setDirty(true);
              }}
            />
          )}
          {tab === "SIGNATURES" && (
            <SignaturesPane w={working} setW={setWorking} setDirty={setDirty}
              selectedSig={selectedSig} setSelectedSig={setSelectedSig} cur={cur} setAttr={setAttr} />
          )}
          {tab === "OUTOFOFFICE" && <OutOfOfficePane cur={cur} setAttr={setAttr} />}
          {tab === "TRUSTED_ADDR" && <TrustedPane w={working} setW={setWorking} setDirty={setDirty} />}
          {tab === "CONTACTS" && <ContactsPane cur={cur} setAttr={setAttr} />}
          {tab === "CALENDAR" && <CalendarPane cur={cur} setAttr={setAttr} w={working} />}
          {tab === "SHARING" && <SharingPane cur={cur} setAttr={setAttr} />}
          {tab === "NOTIFICATIONS" && <NotificationsPane cur={cur} setAttr={setAttr} />}
          {tab === "IMPORT_EXPORT" && <ImportExportPane cur={cur} setAttr={setAttr} w={working} />}
          {tab === "SHORTCUTS" && <ShortcutsPane groups={shortcuts} />}
          {tab === "PREF_ZIMLETS" && <ZimletsPane />}
        </div>
      </div>

      {filterDialog && (
        <FilterDialog
          rule={filterDialog.idx >= 0 ? working.filterRules[filterDialog.idx] : null}
          onClose={() => setFilterDialog(null)}
          onSave={(rule) => {
            setWorking((w) => {
              if (!w) return w;
              const rules = w.filterRules.slice();
              if (filterDialog.idx >= 0) rules[filterDialog.idx] = rule;
              else { rules.push(rule); setSelectedFilter(rules.length - 1); }
              return { ...w, filterRules: rules };
            });
            setDirty(true);
          }}
        />
      )}
    </section>
  );
}

type CurFn = (key: string, def?: string) => string;
type SetAttrFn = (key: string, value: string) => void;

function BChk({ attr, label, def, cur, setAttr }: { attr: string; label: string; def?: boolean; cur: CurFn; setAttr: SetAttrFn }) {
  const on = truthy(cur(attr, def ? "TRUE" : "FALSE"));
  return <Chk checked={on} onChange={(v) => setAttr(attr, v ? "TRUE" : "FALSE")} label={label} />;
}
function BRadios({ attr, options, def, cur, setAttr }: { attr: string; options: [string, string][]; def: string; cur: CurFn; setAttr: SetAttrFn }) {
  return <RadioGroup name={attr} value={cur(attr, def)} onChange={(v) => setAttr(attr, v)} options={options} />;
}
function BSel({ attr, options, def, cur, setAttr }: { attr: string; options: [string, string][]; def: string; cur: CurFn; setAttr: SetAttrFn }) {
  return <Sel value={cur(attr, def)} onChange={(v) => setAttr(attr, v)} options={options} />;
}
function BTxt({ attr, def, ph, size, cur, setAttr }: { attr: string; def?: string; ph?: string; size?: number; cur: CurFn; setAttr: SetAttrFn }) {
  return <Txt value={cur(attr, def || "")} onChange={(v) => setAttr(attr, v)} placeholder={ph} size={size} />;
}
function BNum({ attr, def, min, max, width, cur, setAttr }: { attr: string; def?: string; min?: number; max?: number; width?: number; cur: CurFn; setAttr: SetAttrFn }) {
  return <Num value={cur(attr, def || "0")} onChange={(v) => setAttr(attr, v)} min={min} max={max} width={width} />;
}

function GeneralPane({ cur, setAttr }: { cur: CurFn; setAttr: SetAttrFn }) {
  const tzOptions: [string, string][] = [
    ["America/Anchorage", "GMT -09:00 Alaska"], ["America/Los_Angeles", "GMT -08:00 Pacific"],
    ["America/Denver", "GMT -07:00 Mountain"], ["America/Chicago", "GMT -06:00 Central"],
    ["America/New_York", "GMT -05:00 US/Canada Eastern"], ["UTC", "GMT +00:00 UTC"],
    ["Europe/London", "GMT +00:00 London"], ["Europe/Berlin", "GMT +01:00 Berlin"],
    ["Asia/Kolkata", "GMT +05:30 India"], ["Asia/Tokyo", "GMT +09:00 Tokyo"],
  ];
  return (
    <>
      <Group title="Sign in">
        <Row><BRadios attr="zimbraPrefClientType" options={[["advanced", "Classic"], ["modern", "Modern"]]} def="advanced" cur={cur} setAttr={setAttr} /> <span className="pref-value">Layout</span></Row>
        <Row label="Language:"><BSel attr="zimbraPrefLocale" options={[["en_US", "English (United States)"], ["en_GB", "English (United Kingdom)"]]} def="en_US" cur={cur} setAttr={setAttr} /></Row>
        <Row label="Compose Direction:"><BSel attr="zimbraPrefComposeDirection" options={[["LTR", "Left to Right"], ["RTL", "Right to Left"]]} def="LTR" cur={cur} setAttr={setAttr} /></Row>
        <Row><BChk attr="zimbraPrefShowComposeDirection" label="Show direction buttons in compose toolbar" cur={cur} setAttr={setAttr} /></Row>
        <Row label="Font:"><BSel attr="zimbraPrefFontSize" options={[["normal", "Standard"], ["larger", "Larger"], ["smaller", "Smaller"]]} def="normal" cur={cur} setAttr={setAttr} /></Row>
        <Row label="Time Zone:"><BSel attr="zimbraPrefTimeZoneId" options={tzOptions} def="America/New_York" cur={cur} setAttr={setAttr} /></Row>
        <Row label="Default Web App:"><BSel attr="zimbraPrefDefaultWebApp" options={[["", ""], ["preferred", "Wave Webmail"], ["html", "Standard (HTML)"]]} def="" cur={cur} setAttr={setAttr} /></Row>
      </Group>
      <Group title="Searches">
        <Row label="Search Folders:">
          <BChk attr="zimbraPrefIncludeSpamInSearch" label="Include Spam Folder in Searches" cur={cur} setAttr={setAttr} />
          <BChk attr="zimbraPrefIncludeTrashInSearch" label="Include Trash Folder in Searches" cur={cur} setAttr={setAttr} />
          <BChk attr="zimbraPrefIncludeSharedItemsInSearch" label="Include Shared Items in Searches" cur={cur} setAttr={setAttr} />
        </Row>
        <Row label="Search Language:"><BChk attr="zimbraPrefShowSearchString" label="Show advanced search language in search toolbar" cur={cur} setAttr={setAttr} /></Row>
      </Group>
      <Group title="Other">
        <Row top>
          <div>
            <BChk attr="zimbraFeatureConfirmationPageEnabled" label="Confirm Message Sent" cur={cur} setAttr={setAttr} />
            <Note>Show confirmation of successfully sent messages.</Note>
          </div>
        </Row>
        <Row label="Scrolling:"><BNum attr="zimbraPrefItemsPerVirtualPage" def="50" min={10} max={500} cur={cur} setAttr={setAttr} /> <span className="pref-value">items fetched when scrolling</span></Row>
        <Row label="Settings:"><BChk attr="zimbraPrefShowSelectionCheckbox" label="Display checkboxes to select items in lists" cur={cur} setAttr={setAttr} /></Row>
        <Row label="Print Font Size:"><BSel attr="zimbraPrefDefaultPrintFontSize" options={[["10pt", "10pt"], ["12pt", "12pt"], ["14pt", "14pt"], ["16pt", "16pt"]]} def="12pt" cur={cur} setAttr={setAttr} /></Row>
        <Row label="Email Addresses:"><BChk attr="zimbraPrefShortEmailAddress" label="Display names in place of email addresses when available" def cur={cur} setAttr={setAttr} /></Row>
      </Group>
    </>
  );
}

function AccountsPane({ w, setW, setDirty }: { w: WorkingPrefs; setW: React.Dispatch<React.SetStateAction<WorkingPrefs | null>>; setDirty: (v: boolean) => void }) {
  const primary = primaryIdentity(w);
  const a = primary._attrs || {};
  const ordered = [primary, ...w.identities.filter((i) => i !== primary)];
  return (
    <>
      <Group title="Accounts">
        <table className="pref-table">
          <thead><tr><th>Account Name</th><th>Status</th><th>Email Address</th><th>Type</th></tr></thead>
          <tbody>
            {ordered.map((ident) => (
              <tr key={ident.id}>
                <td>{identityLabel(w, ident)}</td><td>OK</td>
                <td>{ident._attrs?.zimbraPrefFromAddress || w.account.email}</td>
                <td>{ident === primary ? "Primary" : "Persona"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="pref-actions">
          <button type="button" className="btn btn--small" disabled>Add External Account</button>
          <button type="button" className="btn btn--small" disabled>Add Persona</button>
          <button type="button" className="btn btn--small" disabled>Delete</button>
        </div>
      </Group>
      <Group title="Primary Account Settings">
        <Row label="Email address:">
          <Txt value={w.account.email} onChange={(v) => { setW((s) => s ? { ...s, account: { ...s.account, email: v } } : s); setDirty(true); }} />
        </Row>
        <Row label="Account Name:">
          <Txt value={w.account.name} onChange={(v) => { setW((s) => s ? { ...s, account: { ...s.account, name: v } } : s); setDirty(true); }} />
        </Row>
      </Group>
      <Group title="Settings for Sent Messages">
        <Row label="From:" top>
          <div>
            <Note>Choose what appears in the &quot;From&quot; field of email messages</Note>
            <select value={a.zimbraPrefFromAddress || w.account.email} disabled><option>{a.zimbraPrefFromAddress || w.account.email}</option></select>{" "}
            <Txt value={a.zimbraPrefFromDisplay || ""} onChange={(v) => {
              setW((s) => { if (!s) return s; const ids = s.identities.map((i) => i === primary ? { ...i, _attrs: { ...i._attrs, zimbraPrefFromDisplay: v } } : i); return { ...s, identities: ids }; });
              setDirty(true);
            }} />
          </div>
        </Row>
        <Row label="Reply-to:" top>
          <div>
            <Chk checked={truthy(a.zimbraPrefReplyToEnabled)} onChange={(v) => {
              setW((s) => { if (!s) return s; const ids = s.identities.map((i) => i === primary ? { ...i, _attrs: { ...i._attrs, zimbraPrefReplyToEnabled: v ? "TRUE" : "FALSE" } } : i); return { ...s, identities: ids }; });
              setDirty(true);
            }} label={'Set the "Reply-to" field of email messages to:'} />
            <div className="pref-inline">
              <Txt value={a.zimbraPrefReplyToDisplay || ""} onChange={(v) => {
                setW((s) => { if (!s) return s; const ids = s.identities.map((i) => i === primary ? { ...i, _attrs: { ...i._attrs, zimbraPrefReplyToDisplay: v } } : i); return { ...s, identities: ids }; });
                setDirty(true);
              }} />
              <Txt value={a.zimbraPrefReplyToAddress || ""} onChange={(v) => {
                setW((s) => { if (!s) return s; const ids = s.identities.map((i) => i === primary ? { ...i, _attrs: { ...i._attrs, zimbraPrefReplyToAddress: v } } : i); return { ...s, identities: ids }; });
                setDirty(true);
              }} />
            </div>
          </div>
        </Row>
        <Row label="Signature:"><button type="button" className="btn btn--small" disabled>Manage your signatures ...</button></Row>
        <Row label="Delegates:" top>
          <div>
            <Note>The following users have delegated authority to this account</Note>
            <table className="pref-table"><thead><tr><th>Name</th><th>Type</th></tr></thead><tbody><tr><td colSpan={2}>No results found.</td></tr></tbody></table>
            <div className="pref-actions">
              <button type="button" className="btn btn--small" disabled>Add Delegate</button>
              <button type="button" className="btn btn--small" disabled>Edit Permissions</button>
              <button type="button" className="btn btn--small" disabled>Remove</button>
            </div>
          </div>
        </Row>
      </Group>
    </>
  );
}

function MailPane({ cur, setAttr, w, setW, setDirty }: { cur: CurFn; setAttr: SetAttrFn; w: WorkingPrefs; setW: React.Dispatch<React.SetStateAction<WorkingPrefs | null>>; setDirty: (v: boolean) => void }) {
  function popSinceLabel() {
    const raw = cur("zimbraPrefPop3DownloadSince", "");
    const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(raw);
    if (!m) return "";
    const dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
    const p = (n: number) => String(n).padStart(2, "0");
    let hr = dt.getHours();
    const ampm = hr >= 12 ? "PM" : "AM";
    hr = hr % 12 || 12;
    return p(dt.getMonth() + 1) + "/" + p(dt.getDate()) + "/" + String(dt.getFullYear()).slice(-2) + " at " + hr + ":" + p(dt.getMinutes()) + " " + ampm;
  }
  function addEntry(listKey: "junkBlock" | "junkAllow", value: string) {
    const items = value.split(/[,;\s]+/).map((x) => x.trim()).filter((x) => x && (x.indexOf("@") > 0 || /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(x)));
    if (!items.length) return;
    setW((s) => { if (!s) return s; const list = s[listKey].slice(); items.forEach((x) => { if (list.length < 100 && !list.some((y) => y.toLowerCase() === x.toLowerCase())) list.push(x); }); return { ...s, [listKey]: list }; });
    setDirty(true);
  }
  const [blockInput, setBlockInput] = useState("");
  const [allowInput, setAllowInput] = useState("");
  const [blockSel, setBlockSel] = useState<string[]>([]);
  const [allowSel, setAllowSel] = useState<string[]>([]);

  return (
    <>
      <Group title="Displaying Messages">
        <Row label="Check New Mail:"><BSel attr="zimbraPrefMailPollingInterval" options={[["1m", "1 minute"], ["5m", "5 minutes"], ["15m", "15 minutes"], ["30m", "30 minutes"], ["1h", "1 hour"]]} def="5m" cur={cur} setAttr={setAttr} /></Row>
        <Row label="Display Mail:"><BRadios attr="zimbraPrefMessageViewHtmlPreferred" options={[["TRUE", "As HTML (when possible)"], ["FALSE", "As Text"]]} def="TRUE" cur={cur} setAttr={setAttr} /></Row>
        <Row label="Message Preview:">
          <BChk attr="zimbraPrefShowFragments" label="Display snippets of messages in email list" def cur={cur} setAttr={setAttr} />
          <BChk attr="zimbraPrefOpenMailInNewWindow" label="Double-click opens message in new window" cur={cur} setAttr={setAttr} />
          <BChk attr="zimbraPrefDisplayTimeInMailList" label="Always display received time in email list" cur={cur} setAttr={setAttr} />
        </Row>
        <Row label="Images:"><BChk attr="zimbraPrefDisplayExternalImages" label="Display external images automatically in HTML Email" cur={cur} setAttr={setAttr} /></Row>
        <Row label="Reading Pane:">
          <BRadios attr="zimbraPrefMarkMsgRead" options={[["0", "Mark messages in reading pane as read immediately"], ["1", "Mark messages in reading pane as read after seconds"], ["-1", "Do not mark messages in the reading pane as read"]]} def="0" cur={cur} setAttr={setAttr} />
          <div className="pref-inline"><BNum attr="zimbraPrefMarkMsgReadSeconds" def="5" min={1} max={60} width={60} cur={cur} setAttr={setAttr} /> <span className="pref-value">seconds</span></div>
        </Row>
        <Row label="Message Selection:"><BRadios attr="zimbraPrefMailSelectAfterDelete" options={[["next", "Select message below the deleted or moved message"], ["previous", "Select message above the deleted or moved message"], ["adaptive", "Select next message based on previous selections (moving up or down)"]]} def="next" cur={cur} setAttr={setAttr} /></Row>
        <Row label="Message Color:"><BChk attr="zimbraPrefColorMessagesEnabled" label="Set color of messages and conversations according to tag color." cur={cur} setAttr={setAttr} /></Row>
        <Row label="Default Mail Search:"><BTxt attr="zimbraPrefMailInitialSearch" def="in:inbox" size={30} cur={cur} setAttr={setAttr} /></Row>
      </Group>
      <Group title="Receiving Messages">
        <Row top label="Message Arrival:">
          <div>
            <div><span className="pref-value">Forward a copy to:</span> <BTxt attr="zimbraPrefMailForwardingAddress" cur={cur} setAttr={setAttr} /></div>
            <div style={{ marginTop: 4 }}><BChk attr="zimbraPrefMailLocalDeliveryDisabled" label="Remove local copy of message" cur={cur} setAttr={setAttr} /></div>
            <div><span className="pref-value">Send a notification message to:</span> <BTxt attr="zimbraPrefMailNotificationAddress" cur={cur} setAttr={setAttr} /></div>
          </div>
        </Row>
        <Row label="Arrival Notifications:"><BChk attr="zimbraPrefMailToasterEnabled" label="Show a popup notification" cur={cur} setAttr={setAttr} /></Row>
        <Row label="Notification Folders:"><BRadios attr="zimbraPrefShowAllNewMailNotifications" options={[["FALSE", "Display notifications for new messages in Inbox"], ["TRUE", "Display notifications for new messages in any folder"]]} def="FALSE" cur={cur} setAttr={setAttr} /></Row>
        <Row top label="Read Receipt:">
          <div><Note>When I receive a request for a read receipt:</Note><BRadios attr="zimbraPrefMailSendReadReceipts" options={[["NEVER", "Never send a read receipt"], ["ALWAYS", "Always send a read receipt"], ["prompt", "Ask me"]]} def="prompt" cur={cur} setAttr={setAttr} /></div>
        </Row>
        <Row top label="Messages from me:">
          <div><Note>When I receive a message originally sent by me:</Note><BRadios attr="zimbraPrefMessagesFromMe" options={[["inbox", "Place in Inbox"], ["inboxToCc", "Place in Inbox if I\u2019m in To: or Cc:"], ["discard", "Discard message automatically"]]} def="inbox" cur={cur} setAttr={setAttr} /></div>
        </Row>
        <Row label="Duplicate Messages:"><BChk attr="zimbraPrefMessageIdDedupingEnabled" label="Automatically delete duplicate copies of the same message when received" def cur={cur} setAttr={setAttr} /></Row>
      </Group>
      <Group title="Composing Messages">
        <Row label="Compose:"><BRadios attr="zimbraPrefComposeFormat" options={[["html", "As HTML"], ["text", "As Text"]]} def="html" cur={cur} setAttr={setAttr} /></Row>
        <Row label="Font:">
          <BSel attr="zimbraPrefHtmlEditorDefaultFontFamily" options={[["arial, helvetica, sans-serif", "Sans Serif"], ["times new roman, serif", "Serif"], ["courier new, monospace", "Monospace"]]} def="arial, helvetica, sans-serif" cur={cur} setAttr={setAttr} />
          {" Size: "}<BSel attr="zimbraPrefHtmlEditorDefaultFontSize" options={[["10pt", "10pt"], ["12pt", "12pt"], ["14pt", "14pt"], ["18pt", "18pt"]]} def="12pt" cur={cur} setAttr={setAttr} />
          {" Color: "}<Txt value={cur("zimbraPrefHtmlEditorDefaultFontColor", "#000000")} onChange={(v) => setAttr("zimbraPrefHtmlEditorDefaultFontColor", v)} />
        </Row>
        <Row label="Settings:">
          <BChk attr="zimbraPrefAutoSaveDraftInterval" label="Automatically save drafts of messages while you are composing" cur={cur} setAttr={setAttr} />
          <BChk attr="zimbraPrefForwardReplyInOriginalFormat" label="Reply/Forward using format of the original message" def cur={cur} setAttr={setAttr} />
          <BChk attr="zimbraPrefComposeInNewWindow" label="Always compose in new window" cur={cur} setAttr={setAttr} />
          <BChk attr="zimbraPrefSaveToSent" label="Save a copy to Sent folder" def cur={cur} setAttr={setAttr} />
          <BChk attr="zimbraPrefMailRequestReadReceipts" label="Always request read receipt" cur={cur} setAttr={setAttr} />
          <BChk attr="zimbraPrefMandatorySpellCheckEnabled" label="Mandatory spellcheck before sending a message." cur={cur} setAttr={setAttr} />
          <BChk attr="zimbraPrefUseSendMsgShortcut" label="Use keyboard shortcut Ctrl+Enter to send message" def cur={cur} setAttr={setAttr} />
          <BChk attr="zimbraPrefTabInEditorEnabled" label="Pressing the Tab key enters a tab in the editor (rather than moving focus)" cur={cur} setAttr={setAttr} />
        </Row>
        <Row label="Email Reply:">
          <BSel attr="zimbraPrefReplyIncludeOriginalText" options={[["includeBody", "Include original message"], ["doNotInclude", "Do not include original message"]]} def="includeBody" cur={cur} setAttr={setAttr} />
          <BChk attr="zimbraPrefReplyUsePrefix" label="Use prefix" cur={cur} setAttr={setAttr} />
          <BChk attr="zimbraPrefReplyIncludeHeaders" label="Include headers" def cur={cur} setAttr={setAttr} />
        </Row>
        <Row label="Email Forwarding:">
          <BSel attr="zimbraPrefForwardIncludeOriginalText" options={[["includeBody", "Include original message"], ["doNotInclude", "Do not include original message"]]} def="includeBody" cur={cur} setAttr={setAttr} />
          <BChk attr="zimbraPrefForwardUsePrefix" label="Use prefix" cur={cur} setAttr={setAttr} />
          <BChk attr="zimbraPrefForwardIncludeHeaders" label="Include headers" def cur={cur} setAttr={setAttr} />
        </Row>
        <Row top label="Prefix:">
          <div>
            <Note>Prefix included text messages with:</Note>
            <BChk attr="zimbraPrefPrefixGt" label=">" cur={cur} setAttr={setAttr} />
            <BChk attr="zimbraPrefPrefixBar" label="|" cur={cur} setAttr={setAttr} />
            {" "}<BTxt attr="zimbraPrefForwardReplyPrefixChar" def=">" size={3} cur={cur} setAttr={setAttr} />
          </div>
        </Row>
        <Row><span className="pref-note">Additional composing options can be set on the Accounts Page</span></Row>
      </Group>
      <Group title="Junk Mail Options">
        <Row top label="Block messages from:">
          <div>
            <select multiple size={5} className="pref-listbox" value={blockSel} onChange={(e) => setBlockSel(Array.from(e.target.selectedOptions).map((o) => o.value))}>
              {w.junkBlock.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
            <div className="pref-inline">
              <input type="text" placeholder="Email address" value={blockInput} onChange={(e) => setBlockInput(e.target.value)} />
              <button type="button" className="btn btn--small" onClick={() => { addEntry("junkBlock", blockInput); setBlockInput(""); }}>Add</button>
              <button type="button" className="btn btn--small" onClick={() => { setW((s) => s ? { ...s, junkBlock: s.junkBlock.filter((x) => !blockSel.includes(x)) } : s); setDirty(true); setBlockSel([]); }}>Remove</button>
            </div>
            <Note>{w.junkBlock.length} of 100 used.</Note>
          </div>
        </Row>
        <Row top label="Allow messages from:">
          <div>
            <select multiple size={10} className="pref-listbox" value={allowSel} onChange={(e) => setAllowSel(Array.from(e.target.selectedOptions).map((o) => o.value))}>
              {w.junkAllow.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
            <div className="pref-inline">
              <input type="text" placeholder="Email address or domain" value={allowInput} onChange={(e) => setAllowInput(e.target.value)} />
              <button type="button" className="btn btn--small" onClick={() => { addEntry("junkAllow", allowInput); setAllowInput(""); }}>Add</button>
              <button type="button" className="btn btn--small" onClick={() => { setW((s) => s ? { ...s, junkAllow: s.junkAllow.filter((x) => !allowSel.includes(x)) } : s); setDirty(true); setAllowSel([]); }}>Remove</button>
            </div>
            <Note>{w.junkAllow.length} of 100 used.</Note>
          </div>
        </Row>
      </Group>
      <Group title="Access from Other Mail Clients">
        <Row label="When messages are accessed via POP" />
        <Row top label="Message Downloads:">
          <div>
            <BRadios attr="zimbraPrefPop3DownloadOption" options={[["all", "Download all mail, including old mail"], ["new", "Only download new mail beginning now"]]} def="new" cur={cur} setAttr={setAttr} />
            <div className="pref-value">Current value is to only download mail that has arrived after {popSinceLabel()}.</div>
          </div>
        </Row>
        <Row label="Incoming Junk Messages:"><BChk attr="zimbraPrefPop3IncludeSpam" label="Include Junk folder messages" cur={cur} setAttr={setAttr} /></Row>
        <Row top label="Incoming Deleted Messages:">
          <BRadios attr="zimbraPrefPop3DeleteOption" options={[
            ["delete", "Completely remove the incoming Deleted messages. This is the Standard behavior for POP3."],
            ["trash", "Move incoming Deleted messages to the Trash, and mark them as read."],
            ["markRead", "Mark all incoming messages as read, and leave the incoming Deleted messages in the Inbox."],
            ["leave", "Leave incoming Deleted messages in the Inbox."],
          ]} def="delete" cur={cur} setAttr={setAttr} />
        </Row>
      </Group>
    </>
  );
}

function CalendarPane({ cur, setAttr, w }: { cur: CurFn; setAttr: SetAttrFn; w: WorkingPrefs }) {
  const tzOptions: [string, string][] = [
    ["America/New_York", "GMT -05:00 US/Canada Eastern"], ["America/Chicago", "GMT -06:00 Central"],
    ["America/Denver", "GMT -07:00 Mountain"], ["America/Los_Angeles", "GMT -08:00 Pacific"],
    ["America/Anchorage", "GMT -09:00 Alaska"], ["UTC", "GMT +00:00 UTC"],
    ["Europe/London", "GMT +00:00 London"], ["Europe/Berlin", "GMT +01:00 Berlin"], ["Asia/Tokyo", "GMT +09:00 Tokyo"],
  ];
  const tz = cur("zimbraPrefTimeZoneId", "America/New_York");
  const tzLabel = (tzOptions.find((x) => x[0] === tz) || tzOptions[0])[1];
  const minutes = (attr: string, def: number) => {
    const raw = cur(attr, String(def));
    const m = /^(\d+)m$/.exec(raw);
    return m ? m[1] : /^\d+$/.test(raw) ? raw : String(def);
  };
  const workDays: [string, string, boolean][] = [["Sun", "zimbraPrefCalendarWorkDaySun", false], ["Mon", "zimbraPrefCalendarWorkDayMon", true], ["Tue", "zimbraPrefCalendarWorkDayTue", true], ["Wed", "zimbraPrefCalendarWorkDayWed", true], ["Thu", "zimbraPrefCalendarWorkDayThu", true], ["Fri", "zimbraPrefCalendarWorkDayFri", true], ["Sat", "zimbraPrefCalendarWorkDaySat", false]];
  return (
    <>
      <Group title="General">
        <Row label="Default View:"><BSel attr="zimbraPrefCalendarInitialView" options={[["day", "Day View"], ["workWeek", "Work Week View"], ["week", "Week View"], ["month", "Month View"], ["list", "List View"]]} def="workWeek" cur={cur} setAttr={setAttr} /></Row>
        <Row label="Start week on:"><BSel attr="zimbraPrefCalendarFirstDayOfWeek" options={[["0", "Sunday"], ["1", "Monday"], ["2", "Tuesday"], ["3", "Wednesday"], ["4", "Thursday"], ["5", "Friday"], ["6", "Saturday"]]} def="0" cur={cur} setAttr={setAttr} /></Row>
        <Row label="Default appointment visibility:"><BSel attr="zimbraPrefCalendarApptVisibility" options={[["public", "Public"], ["private", "Private"]]} def="public" cur={cur} setAttr={setAttr} /></Row>
        <Row top>
          <div>
            <BChk attr="zimbraPrefCalendarAlwaysShowMiniCal" label="Always show the mini-calendar" cur={cur} setAttr={setAttr} />
            <BChk attr="zimbraPrefShowCalendarWeek" label="Show Calendars with week numbers" cur={cur} setAttr={setAttr} />
            <BChk attr="zimbraPrefCalendarAutoAddInvites" label="Automatically add received appointments to calendar" def cur={cur} setAttr={setAttr} />
            <BChk attr="zimbraPrefCalendarShowDeclinedMeetings" label="Show declined meetings" def cur={cur} setAttr={setAttr} />
          </div>
        </Row>
        <Row label="Invitation Response:"><BChk attr="zimbraPrefDeleteInviteOnReply" label="Delete invite on reply" def cur={cur} setAttr={setAttr} /></Row>
        <Row top label="Forward Invites:">
          <div className="pref-inline"><span className="pref-note">For my shared default Calendar forward my invites to</span> <BTxt attr="zimbraPrefCalendarForwardInvitesTo" cur={cur} setAttr={setAttr} /></div>
        </Row>
        <Row top label="Show reminders:">
          <div>
            <BChk attr="zimbraPrefCalendarReminderNever" label="Never" cur={cur} setAttr={setAttr} />
            <BChk attr="zimbraPrefCalendarShowPastDueReminders" label="Show reminders for past-due meetings" def cur={cur} setAttr={setAttr} />
            <BChk attr="zimbraPrefCalendarReminderSoundsEnabled" label="Play a sound (requires QuickTime or Windows Media plugin)" def cur={cur} setAttr={setAttr} />
            <BChk attr="zimbraPrefCalendarReminderFlashTitle" label="Flash the browser title" def cur={cur} setAttr={setAttr} />
            <BChk attr="zimbraPrefCalendarToasterEnabled" label="Show a popup notification" cur={cur} setAttr={setAttr} />
          </div>
        </Row>
        <Row label="Default appointment duration:"><Num value={minutes("zimbraPrefCalendarDefaultApptDuration", 60)} onChange={(v) => setAttr("zimbraPrefCalendarDefaultApptDuration", v + "m")} min={15} width={60} /> <span className="pref-value">minutes</span></Row>
        <Row label="Calendar scaling:"><Num value={30} onChange={() => {}} min={15} width={60} /> <span className="pref-value">minutes</span></Row>
      </Group>
      <Group title="Work week and hours">
        <Row label="Work week:">{workDays.map(([label, attr, def]) => <BChk key={attr} attr={attr} label={label} def={def} cur={cur} setAttr={setAttr} />)}</Row>
        <Row top label="Work hours:">
          <div className="pref-inline">
            <BRadios attr="zimbraPrefCalendarWorkingHoursMode" options={[["normal", "Normal"], ["custom", "Custom"]]} def="normal" cur={cur} setAttr={setAttr} />
            <button type="button" className="btn btn--small" disabled>Customize</button>
          </div>
        </Row>
        <Row top><Note>The timings follow your time zone preferences.<br />Your preferred time zone is : {tzLabel}</Note></Row>
      </Group>
      <Group title="Creating Appointments">
        <Row label="Default calendar:"><BSel attr="zimbraPrefDefaultCalendarId" options={[["10", "Calendar"]]} def="10" cur={cur} setAttr={setAttr} /></Row>
        <Row label="QuickAdd Dialog :"><BChk attr="zimbraPrefCalendarUseQuickAdd" label="Use the QuickAdd dialog when creating new appointments" def cur={cur} setAttr={setAttr} /></Row>
        <Row label="Time Zones:"><BChk attr="zimbraPrefUseTimeZoneListInCalendar" label="Show time zone for the start and end time when creating an appointment" cur={cur} setAttr={setAttr} /></Row>
      </Group>
      <Group title="Permissions">
        <Note>Note: Users provided below must be on this mail system ({(w.account.email || "wavecable.com").split("@")[1] || "wavecable.com"}). You may use the full email address, or just the username.</Note>
        <Row top label="Free / Busy:">
          <div>
            <BRadios attr="zimbraPrefCalendarFreeBusy" options={[
              ["pub", "Allow both internal and external users to see my free/busy information"],
              ["all", "Allow only users of internal domains to see my free/busy information"],
              ["dom", "Allow only users of my domain to see my free/busy information"],
              ["none", "Don\u2019t let anyone see my free/busy information"],
              ["usr", "Allow only the following internal users to see my free/busy information:"],
            ]} def="pub" cur={cur} setAttr={setAttr} />
            <TextArea value={cur("zimbraPrefCalendarFreeBusyACLUsers")} onChange={(v) => setAttr("zimbraPrefCalendarFreeBusyACLUsers", v)} rows={2} width={260} label="Free/busy users" />
          </div>
        </Row>
        <Row top label="Invites:">
          <div>
            <BRadios attr="zimbraPrefCalendarInvite" options={[
              ["pub", "Allow both internal and external users to invite me to meetings"],
              ["all", "Allow only internal users to invite me to meetings"],
              ["none", "Don\u2019t let anyone invite me to meetings"],
              ["usr", "Allow only the following internal users to invite me to meetings:"],
            ]} def="pub" cur={cur} setAttr={setAttr} />
            <TextArea value={cur("zimbraPrefCalendarInviteACLUsers")} onChange={(v) => setAttr("zimbraPrefCalendarInviteACLUsers", v)} rows={2} width={260} label="Invite users" />
          </div>
        </Row>
        <Row top><BChk attr="zimbraPrefCalendarSendInviteDeniedAutoReply" label="Send auto-reply to users who are denied from inviting me" cur={cur} setAttr={setAttr} /></Row>
      </Group>
      <Group title="Apple iCal">
        <Note>Note: Apple iCal can be configured to access your Calendars using the CalDAV protocol. When this preference is enabled, shared calendars are displayed in the iCal account\u2019s Delegation tab so you can delegate access to your Calendars to other users.</Note>
        <Row top><BChk attr="zimbraPrefAppleIcalDelegationEnabled" label="Enable delegation for Apple iCal CalDAV client" cur={cur} setAttr={setAttr} /></Row>
      </Group>
    </>
  );
}

function FiltersPane({
  w, selectedFilter, setSelectedFilter, onCreate, onEdit, onDelete, onMove,
}: { w: WorkingPrefs; selectedFilter: number; setSelectedFilter: (i: number) => void; onCreate: () => void; onEdit: () => void; onDelete: () => void; onMove: (dir: 1 | -1) => void }) {
  const rules = w.filterRules;
  return (
    <>
      <Note>Note: Changes to filter rules are saved immediately.</Note>
      <Group title="Activity Stream Filters">
        <div className="pref-actions"><button type="button" className="btn btn--small" disabled>Activity Stream Settings</button></div>
        <Note>Rules may be set so when you receive less important messages, they are moved out of your Inbox and into an Activity Stream folder that you can check at your convenience.</Note>
      </Group>
      <div className="pref-group">
        <div className="pref-group__title">Incoming Message Filters <span className="pref-group__title-alt">Outgoing Message Filters</span></div>
        <div className="pref-actions">
          <button type="button" className="btn btn--small" onClick={onCreate}>Create Filter</button>
          <button type="button" className="btn btn--small" onClick={onEdit}>Edit Filter</button>
          <button type="button" className="btn btn--small" onClick={onDelete}>Delete Filter</button>
          <button type="button" className="btn btn--small" disabled>Run Filter</button>
        </div>
        <div className="pref-subtitle">Active Filters</div>
        {rules.length ? (
          <table className="pref-table">
            <thead><tr><th /><th>Filter Name</th><th>Conditions</th><th>Actions</th></tr></thead>
            <tbody>
              {rules.map((rule, i) => (
                <tr key={i}>
                  <td><input type="radio" name="flt-sel" checked={selectedFilter === i} onChange={() => setSelectedFilter(i)} /></td>
                  <td>{rule.name}</td>
                  <td>{(rule.cond || "from") + " contains " + rule.text}</td>
                  <td>{rule.action + (rule.folder ? " \u2192 " + rule.folder : "")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Note>No results found.</Note>}
        <div className="pref-actions">
          <button type="button" className="btn btn--small" onClick={onCreate}>Add</button>
          <button type="button" className="btn btn--small" onClick={onDelete}>Remove</button>
          <button type="button" className="btn btn--small" onClick={() => onMove(-1)}>Move Up</button>
          <button type="button" className="btn btn--small" onClick={() => onMove(1)}>Move Down</button>
        </div>
      </div>
      <Group title="Available Filters">{null}</Group>
    </>
  );
}

function FilterDialog({ rule, onClose, onSave }: { rule: FilterRule | null; onClose: () => void; onSave: (r: FilterRule) => void }) {
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(rule?.name || "");
  const [cond, setCond] = useState(rule?.cond || "from");
  const [text, setText] = useState(rule?.text || "");
  const [action, setAction] = useState(rule?.action || "move");
  const [folder, setFolder] = useState(rule?.folder || "2");
  return (
    <Modal title={rule ? "Edit Filter" : "Create Filter"} onClose={onClose} initialFocusRef={nameRef}
      buttons={[{ label: "Cancel" }, {
        label: "Save", primary: true, onClick: () => {
          if (!name.trim()) { window.alert("Enter a filter name."); return false; }
          if (!text.trim()) { window.alert("Enter a value to match."); return false; }
          onSave({ name: name.trim(), cond, text: text.trim(), action, folder, active: true });
          return true;
        },
      }]}>
      <div className="field"><label htmlFor="flt-name">Filter Name:</label><input ref={nameRef} id="flt-name" type="text" value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="field"><label htmlFor="flt-cond">Condition:</label>
        <select id="flt-cond" value={cond} onChange={(e) => setCond(e.target.value)}>
          <option value="from">From contains</option><option value="subject">Subject contains</option><option value="to">To contains</option>
        </select>
      </div>
      <div className="field"><label htmlFor="flt-text">Value:</label><input id="flt-text" type="text" value={text} onChange={(e) => setText(e.target.value)} /></div>
      <div className="field"><label htmlFor="flt-act">Action:</label>
        <select id="flt-act" value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="move">Move to folder</option><option value="tag">Tag with</option><option value="read">Mark as read</option><option value="flag">Flag</option>
        </select>
      </div>
      <div className="field"><label htmlFor="flt-folder">Folder / Tag:</label>
        <select id="flt-folder" value={folder} onChange={(e) => setFolder(e.target.value)}>
          <option value="2">Inbox</option><option value="5">Sent</option><option value="6">Drafts</option><option value="4">Junk</option><option value="3">Trash</option>
        </select>
      </div>
    </Modal>
  );
}

function SignaturesPane({
  w, setW, setDirty, selectedSig, setSelectedSig, cur, setAttr,
}: {
  w: WorkingPrefs; setW: React.Dispatch<React.SetStateAction<WorkingPrefs | null>>; setDirty: (v: boolean) => void;
  selectedSig: number; setSelectedSig: (i: number) => void; cur: CurFn; setAttr: SetAttrFn;
}) {
  const sig = w.signatures[selectedSig] || w.signatures[0];
  const fmt = sig?.content?.[0]?.type || "text/plain";
  const content = sig?.content?.[0]?._content || "";
  const primary = primaryIdentity(w);
  const ordered = [primary, ...w.identities.filter((i) => i !== primary)];
  const sigOpts: [string, string][] = w.signatures.map((s) => [s.id, s.name || "(unnamed)"]);

  function updateSig(patch: Partial<{ name: string; type: string; content: string }>) {
    setW((s) => {
      if (!s) return s;
      const sigs = s.signatures.slice();
      const target = { ...sigs[selectedSig] };
      if (patch.name !== undefined) target.name = patch.name;
      const c = [{ ...target.content[0] }];
      if (patch.type !== undefined) c[0].type = patch.type;
      if (patch.content !== undefined) c[0]._content = patch.content;
      target.content = c;
      sigs[selectedSig] = target;
      return { ...s, signatures: sigs };
    });
    setDirty(true);
  }
  function identSigSelect(ident: Identity, attr: string) {
    const current = ident._attrs?.[attr] || "";
    const hasCurrent = w.signatures.some((s) => String(s.id) === String(current));
    return (
      <select value={hasCurrent ? current : ""} onChange={(e) => {
        const val = e.target.value;
        setW((s) => { if (!s) return s; const ids = s.identities.map((i) => i === ident ? { ...i, _attrs: { ...i._attrs, [attr]: val } } : i); return { ...s, identities: ids }; });
        setDirty(true);
      }}>
        <option value="">No signature</option>
        {sigOpts.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    );
  }
  return (
    <>
      <Group title="Signatures">
        <Row>
          <select value={selectedSig} onChange={(e) => setSelectedSig(Number(e.target.value))}>
            {w.signatures.map((s, i) => <option key={s.id} value={i}>{s.name || "(unnamed)"}</option>)}
          </select>
        </Row>
        <Row label="Name:"><Txt value={sig?.name || ""} onChange={(v) => updateSig({ name: v })} /></Row>
        <Row>
          <select value={fmt} onChange={(e) => updateSig({ type: e.target.value })}>
            <option value="text/plain">Format As Plain Text</option><option value="text/html">Format As HTML</option>
          </select>
        </Row>
        <Row top><TextArea value={content} onChange={(v) => updateSig({ content: v })} rows={5} width="min(620px,100%)" label="Signature text" /></Row>
        <Row>
          <div className="pref-actions">
            <button type="button" className="btn btn--small" onClick={() => {
              setW((s) => { if (!s) return s; const sigs = [...s.signatures, { name: "New Signature", id: "sig-" + Date.now().toString(36), content: [{ type: "text/plain", _content: "" }] }]; setSelectedSig(sigs.length - 1); return { ...s, signatures: sigs }; });
              setDirty(true);
            }}>New Signature</button>
            <button type="button" className="btn btn--small" onClick={() => {
              if (w.signatures.length <= 1) { window.alert("At least one signature is required."); return; }
              setW((s) => { if (!s) return s; const sigs = s.signatures.filter((_, i) => i !== selectedSig); return { ...s, signatures: sigs }; });
              setSelectedSig(Math.max(0, selectedSig - 1));
              setDirty(true);
            }}>Delete</button>
          </div>
        </Row>
        <Row label="Attach Contact as vCard:"><button type="button" className="btn btn--small" disabled>Browse...</button> <button type="button" className="btn btn--small" disabled>Clear</button></Row>
      </Group>
      <Group title="Using Signatures">
        <table className="pref-table">
          <thead><tr><th /><th>New Messages</th><th>Replies &amp; Forwards</th></tr></thead>
          <tbody>
            {ordered.map((ident) => (
              <tr key={ident.id}>
                <td>{identityLabel(w, ident)}:</td>
                <td>{identSigSelect(ident, "zimbraPrefDefaultSignatureId")}</td>
                <td>{identSigSelect(ident, "zimbraPrefForwardReplySignatureId")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Row top label="Signature Placement:"><BRadios attr="zimbraPrefMailSignatureStyle" options={[["outlook", "Above included messages"], ["standard", "Below included messages"]]} def="outlook" cur={cur} setAttr={setAttr} /></Row>
      </Group>
    </>
  );
}

function OutOfOfficePane({ cur, setAttr }: { cur: CurFn; setAttr: SetAttrFn }) {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const today = pad(d.getMonth() + 1) + "/" + pad(d.getDate()) + "/" + d.getFullYear();
  return (
    <Group title="Out of Office">
      <Row label="Out of Office:"><BRadios attr="zimbraPrefOutOfOfficeReplyEnabled" options={[["FALSE", "Do not send auto replies"], ["TRUE", "Send auto-reply message"]]} def="FALSE" cur={cur} setAttr={setAttr} /></Row>
      <Row top label="Auto-Reply Message:"><TextArea value={cur("zimbraPrefOutOfOfficeReply")} onChange={(v) => setAttr("zimbraPrefOutOfOfficeReply", v)} rows={4} label="Auto-reply message" /></Row>
      <Row label="External Senders:"><BSel attr="zimbraPrefExternalSendersType" options={[["ALL", "Send standard auto-reply message"], ["INTERNAL", "Send auto-reply message to internal senders"], ["EXTERNAL", "Send auto-reply message to external senders"]]} def="ALL" cur={cur} setAttr={setAttr} /></Row>
      <Row top label="Time Period:">
        <div>
          <BChk attr="zimbraPrefOutOfOfficeTimeRangeEnabled" label="Send auto-replies during the following time period:" cur={cur} setAttr={setAttr} />
          <div className="pref-inline"><span>Start:</span> <BTxt attr="zimbraPrefOutOfOfficeFromDate" def={today} ph="mm/dd/yyyy" size={12} cur={cur} setAttr={setAttr} /> <BTxt attr="zimbraPrefOutOfOfficeFromTime" def="Midnight" ph="time" size={9} cur={cur} setAttr={setAttr} /></div>
          <div className="pref-inline"><BChk attr="zimbraPrefOutOfOfficeAllDay" label="All Day" def cur={cur} setAttr={setAttr} /></div>
          <div className="pref-inline"><span>End:</span> <BTxt attr="zimbraPrefOutOfOfficeUntilDate" def={today} ph="mm/dd/yyyy" size={12} cur={cur} setAttr={setAttr} /> <BTxt attr="zimbraPrefOutOfOfficeUntilTime" def="11:59 PM" ph="time" size={9} cur={cur} setAttr={setAttr} /></div>
        </div>
      </Row>
      <Row top label="Calendar Appointment:">
        <div className="pref-inline">
          <BChk attr="zimbraPrefOutOfOfficeAppointment" label="Create appointment and display as:" cur={cur} setAttr={setAttr} />
          <BSel attr="zimbraPrefOutOfOfficeAppointmentStatus" options={[["Out of Office", "Out of Office"], ["Busy", "Busy"], ["Auto Reply", "Auto Reply"]]} def="Out of Office" cur={cur} setAttr={setAttr} />
        </div>
      </Row>
    </Group>
  );
}

function TrustedPane({ w, setW, setDirty }: { w: WorkingPrefs; setW: React.Dispatch<React.SetStateAction<WorkingPrefs | null>>; setDirty: (v: boolean) => void }) {
  const [input, setInput] = useState("");
  const [sel, setSel] = useState<string[]>([]);
  return (
    <Group title="Trusted Addresses / Domains">
      <Note>Mail from these addresses or domains will be considered trusted and images will automatically be displayed.</Note>
      <Row>
        <div className="pref-actions">
          <input type="text" placeholder="Email address or domain" value={input} onChange={(e) => setInput(e.target.value)} />
          <button type="button" className="btn btn--small" onClick={() => {
            const items = input.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
            if (!items.length) return;
            setW((s) => { if (!s) return s; const list = s.trusted.slice(); items.forEach((x) => { if (!list.some((y) => y.toLowerCase() === x.toLowerCase())) list.push(x); }); return { ...s, trusted: list }; });
            setDirty(true); setInput("");
          }}>Add</button>
        </div>
      </Row>
      <Row top>
        <div className="pref-inline">
          <select multiple size={10} className="pref-listbox" style={{ minWidth: 320 }} value={sel} onChange={(e) => setSel(Array.from(e.target.selectedOptions).map((o) => o.value))}>
            {w.trusted.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
          <button type="button" className="btn btn--small" onClick={() => { setW((s) => s ? { ...s, trusted: s.trusted.filter((x) => !sel.includes(x)) } : s); setDirty(true); setSel([]); }}>Remove</button>
        </div>
      </Row>
      <Row><Note>{w.trusted.length} of 500 used.</Note></Row>
    </Group>
  );
}

function ContactsPane({ cur, setAttr }: { cur: CurFn; setAttr: SetAttrFn }) {
  return (
    <Group title="Options">
      <Row label="Settings:"><BChk attr="zimbraPrefAutoAddAddressEnabled" label='Add new contacts to "Emailed Contacts"' def cur={cur} setAttr={setAttr} /></Row>
      <Row label="Autocomplete:">
        <BChk attr="zimbraPrefSharedAddrBookAutoCompleteEnabled" label="Include addresses in shared contacts" cur={cur} setAttr={setAttr} />
        <BChk attr="zimbraPrefAutoCompleteQuickCompletionOnComma" label="Select autocomplete match when a comma is typed" def cur={cur} setAttr={setAttr} />
      </Row>
    </Group>
  );
}

function ImportExportPane({ cur, setAttr, w }: { cur: CurFn; setAttr: SetAttrFn; w: WorkingPrefs }) {
  const [expType, setExpType] = useState("account");
  function doExport() {
    let data: unknown, name: string;
    if (expType === "contacts") { data = { note: "Contacts export is not available in this snapshot." }; name = "contacts.json"; }
    else if (expType === "calendar") { data = { calendar: [] }; name = "calendar.json"; }
    else { data = { attrs: w.attrs, signatures: w.signatures, identities: w.identities, filterRules: w.filterRules }; name = "account-preferences.json"; }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { try { URL.revokeObjectURL(a.href); } catch {} if (a.parentNode) a.parentNode.removeChild(a); }, 1000);
  }
  return (
    <>
      <Group title="Import">
        <Row label="File:"><input type="file" /></Row>
        <Row label="Destination:"><BSel attr="zimbraPrefImportDestination" options={[["all", "All folders"]]} def="all" cur={cur} setAttr={setAttr} /></Row>
        <Row><button type="button" className="btn btn--small" disabled>Import</button></Row>
      </Group>
      <Group title="Export">
        <Row label="Type:">
          <div className="pref-radio-group">
            <label className="pref-radio"><input type="radio" name="exp-type" checked={expType === "account"} onChange={() => setExpType("account")} /> Account</label>
            <label className="pref-radio"><input type="radio" name="exp-type" checked={expType === "calendar"} onChange={() => setExpType("calendar")} /> Calendar</label>
            <label className="pref-radio"><input type="radio" name="exp-type" checked={expType === "contacts"} onChange={() => setExpType("contacts")} /> Contacts</label>
          </div>
        </Row>
        <Row><Note>All account data can be exported to a &quot;Tar-GZipped&quot; (.tgz) format which can be imported back into the system.</Note></Row>
        <Row label="Source:"><BSel attr="zimbraPrefExportSource" options={[["all", "All folders"]]} def="all" cur={cur} setAttr={setAttr} /></Row>
        <Row><BChk attr="zimbraPrefExportAdvanced" label="Advanced settings" cur={cur} setAttr={setAttr} /></Row>
        <Row><button type="button" className="btn btn--small" onClick={doExport}>Export</button></Row>
      </Group>
    </>
  );
}

function SharingPane({ cur, setAttr }: { cur: CurFn; setAttr: SetAttrFn }) {
  const emptyTable = (cols: string[]) => (
    <table className="pref-table">
      <thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
      <tbody><tr><td colSpan={cols.length}>No results found.</td></tr></tbody>
    </table>
  );
  return (
    <>
      <Note>Note: Changes to shares are saved immediately.</Note>
      <Group title="Folders that have been shared with me but not yet accepted">
        <Note>Folders that have been shared with me but not yet accepted</Note>
        <Row><BRadios attr="zimbraPrefSharedFolderFilterMode" options={[["group", "Show folders shared with me through a distribution list"], ["user", "Show folders shared with me by the following user:"]]} def="group" cur={cur} setAttr={setAttr} /></Row>
        <Row><BTxt attr="zimbraPrefSharedFolderFilterUser" cur={cur} setAttr={setAttr} /></Row>
        <Row><div className="pref-actions"><button type="button" className="btn btn--small" disabled>Find Shares</button></div></Row>
        {emptyTable(["Owner", "Item Type", "Role", "Actions", "With"])}
      </Group>
      <Group title="Folders shared with me that I have accepted">
        <Note>Folders shared with me that I have accepted</Note>
        {emptyTable(["Owner", "Item Type", "Role", "Folder", "With"])}
      </Group>
      <Group title="Folders shared by me">
        <Note>Folders shared by me</Note>
        {emptyTable(["With", "Item Type", "Role", "Actions"])}
      </Group>
      <Group title="Share A Folder">
        <Note>To share a folder, choose the type and then press the &quot;Share&quot; button.</Note>
        <Row label="Folder type:"><BSel attr="zimbraPrefShareFolderType" options={[["mail", "Mail Folder"], ["calendar", "Calendar"], ["contacts", "Address Book"]]} def="mail" cur={cur} setAttr={setAttr} /> <button type="button" className="btn btn--small" disabled>Share</button></Row>
      </Group>
    </>
  );
}

function NotificationsPane({ cur, setAttr }: { cur: CurFn; setAttr: SetAttrFn }) {
  return (
    <Group title="Notifications By Email">
      <Row label="Notify:"><BTxt attr="zimbraPrefNotificationEmailAddress" ph="e.g. bob@example.com" size={30} cur={cur} setAttr={setAttr} /></Row>
    </Group>
  );
}

function ZimletsPane() {
  return (
    <Group title="Webapps">
      <Note>Webapps are add-on applications that enhance the functionality of your client. This table allows you to enable or disable individual webapps.</Note>
      <table className="pref-table">
        <thead><tr><th>Active</th><th>Name</th><th>Description</th></tr></thead>
        <tbody>
          <tr><td><input type="checkbox" defaultChecked /></td><td>Search Highlighter</td><td>After a mail search, this Zimlet highlights Search terms with yellow color.</td></tr>
          <tr><td><input type="checkbox" defaultChecked /></td><td>Set default client</td><td>Allow admin to Enable/Disable switching between Classic UI to modern UI.</td></tr>
        </tbody>
      </table>
    </Group>
  );
}

function ShortcutsPane({ groups }: { groups: ShortcutGroup[] }) {
  return (
    <div className="pref-group">
      <div className="pref-group__title">
        Wave Webmail Keyboard Shortcuts
        <button type="button" className="btn btn--small shortcut-print" style={{ float: "right" }} onClick={() => { try { window.print(); } catch {} }}>Print</button>
      </div>
      <div className="ZmShortcutList">
        {groups.map((g) => (
          <dl className="shortcutListMap" key={g.title}>
            {createElement("lh", { className: "pref-subtitle" }, g.title)}
            {g.rows.map((row, i) => (
              <div key={i} style={{ display: "contents" }}>
                <dt><span className="shortcut-key">{row.key}</span></dt>
                <dd>{row.desc}</dd>
              </div>
            ))}
          </dl>
        ))}
      </div>
    </div>
  );
}

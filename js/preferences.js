/* Wave Preferences application — tabs over an in-memory copy of the account
 * preferences (window.MAIL_PREFS). Save commits the working copy back to
 * MailStore.prefs; Cancel / Undo Changes restore the last saved copy. */
window.PrefsApp = (function () {
  "use strict";
  const $ = UI.$, $$ = UI.$$, esc = UI.esc;

  const TABS = [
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
    { key: "PREF_ZIMLETS", label: "Webapps" }
  ];

  const ALLOW_DEFAULT = ["em.harborfreight.com"];
  const S = {
    tab: "GENERAL",
    saved: null,
    working: null,
    dirty: false,
    selectedSig: 0,
    selectedFilter: -1,
    booted: false
  };

  function appName() { return (window.MailStore.catalog && MailStore.catalog.appName) || "Wave Webmail"; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function tabInfo(key) { return TABS.find((t) => t.key === (key || S.tab)) || TABS[0]; }
  function primaryIdentity() {
    const ids = (S.working && S.working.identities) || [];
    const hit = ids.find((i) => i && i.name === "DEFAULT") ||
      ids.find((i) => i && i._attrs && i._attrs.zimbraPrefIdentityName === "DEFAULT");
    return hit || ids[0] || { _attrs: {} };
  }
  function identityLabel(ident) {
    if (!ident) return "";
    if (ident === primaryIdentity()) return (S.working && S.working.account && S.working.account.name) || "";
    return ident.name || (ident._attrs && ident._attrs.zimbraPrefIdentityName) || "";
  }

  function makeBase() {
    const p = (window.MailStore && MailStore.prefs) || {};
    const attrs = clone(p.attrs || {});
    const signatures = clone(p.signatures || []);
    if (!signatures.length) signatures.push({ name: "Signature", id: "sig-1", content: [{ type: "text/plain", _content: "" }] });
    signatures.forEach((s) => {
      if (!s.content || !s.content.length) s.content = [{ type: "text/plain", _content: "" }];
      if (s.content[0]._content === undefined) s.content[0]._content = "";
    });
    const identities = clone(p.identities || []);
    const u = (window.MailStore.catalog && MailStore.catalog.user) || {};
    if (!identities.length) {
      identities.push({
        name: "DEFAULT", id: "ident-1",
        _attrs: { zimbraPrefFromAddress: u.login || u.email || "", zimbraPrefFromDisplay: u.name || "", zimbraPrefMailSignature: "" }
      });
    }
    const ident = identities.find((i) => i.name === "DEFAULT" || (i._attrs && i._attrs.zimbraPrefIdentityName === "DEFAULT")) || identities[0];
    if (!ident._attrs) ident._attrs = {};
    const email = ident._attrs.zimbraPrefFromAddress || u.email || u.login || "";
    const accountName = ident._attrs.zimbraPrefFromDisplay || ident._attrs.zimbraPrefIdentityName || ident.name || "Primary Account";
    return {
      attrs: attrs,
      signatures: signatures,
      identities: identities,
      filterRules: clone(p.filters || p.filterRules || []),
      trusted: String(attrs.zimbraPrefMailTrustedSenderList || "").split(/[,\n]+/).map((x) => x.trim()).filter(Boolean),
      junkBlock: String(attrs.zimbraPrefJunkBlockList || "").split(/[,\n]+/).map((x) => x.trim()).filter(Boolean),
      junkAllow: String(attrs.zimbraPrefJunkAllowList || "").split(/[,\n]+/).map((x) => x.trim()).filter(Boolean),
      account: { name: accountName, email: email }
    };
  }

  /* ---------- control helpers ---------- */
  function has(key) { return Object.prototype.hasOwnProperty.call(S.working.attrs, key); }
  function cur(key, def) {
    if (has(key) && S.working.attrs[key] !== undefined && S.working.attrs[key] !== null) return String(S.working.attrs[key]);
    return def === undefined ? "" : String(def);
  }
  function truthy(v) { return v === true || /^(true|1|yes|on|html)$/i.test(String(v == null ? "" : v)); }
  function chk(attr, label, def) {
    const on = has(attr) ? truthy(S.working.attrs[attr]) : !!def;
    return '<label class="pref-check"><input type="checkbox" data-attr="' + esc(attr) + '"' + (on ? " checked" : "") + '> ' + label + "</label>";
  }
  function radios(attr, options, def) {
    const v = cur(attr, def === undefined ? (options[0] && options[0][0]) : def);
    return '<div class="pref-radio-group">' + options.map(([val, label]) =>
      '<label class="pref-radio"><input type="radio" name="rg-' + esc(attr) + '" data-attr="' + esc(attr) + '" value="' + esc(val) + '"' +
      (String(v) === String(val) ? " checked" : "") + "> " + label + "</label>").join("") + "</div>";
  }
  function sel(attr, options, def) {
    const v = cur(attr, def === undefined ? (options[0] && options[0][0]) : def);
    const opts = options.slice();
    if (!opts.some(([val]) => String(val) === v)) opts.unshift([v, v]);
    return '<select data-attr="' + esc(attr) + '">' + opts.map(([val, label]) =>
      '<option value="' + esc(val) + '"' + (String(v) === String(val) ? " selected" : "") + ">" + esc(label) + "</option>").join("") + "</select>";
  }
  function txt(attr, def, ph, size) {
    return '<input type="text" data-attr="' + esc(attr) + '" value="' + esc(cur(attr, def)) + '"' +
      (size ? ' size="' + size + '"' : "") + (ph ? ' placeholder="' + esc(ph) + '"' : "") + ">";
  }
  function num(attr, def, min, max, size) {
    return '<input type="number" data-attr="' + esc(attr) + '" value="' + esc(cur(attr, def)) + '"' +
      (min !== undefined ? ' min="' + min + '"' : "") + (max !== undefined ? ' max="' + max + '"' : "") +
      (size ? ' style="width:' + size + 'px"' : ' style="width:70px"') + ">";
  }
  function grp(title, rows) {
    return '<div class="pref-group"><div class="pref-group__title">' + esc(title) + "</div>" + rows + "</div>";
  }
  function r(label, field, top) {
    return '<div class="pref-row' + (top ? " pref-row--top" : "") + '"><div class="pref-row__label">' + label + '</div><div class="pref-row__field">' + field + "</div></div>";
  }
  function idField(key, ph) {
    const a = primaryIdentity()._attrs || {};
    return '<input type="text" data-bind="identity:' + esc(key) + '" value="' + esc(a[key] == null ? "" : a[key]) + '"' +
      (ph ? ' placeholder="' + esc(ph) + '"' : "") + ">";
  }

  /* ---------- init / shell ---------- */
  function init() {
    if (S.booted) return;
    S.booted = true;
    S.saved = makeBase();
    S.working = clone(S.saved);
    const prefs = $(".prefs");
    if (prefs && !$("#prefs-toolbar")) {
      const tb = document.createElement("div");
      tb.className = "prefs__toolbar";
      tb.id = "prefs-toolbar";
      tb.innerHTML =
        '<button type="button" class="btn" id="prefs-undo" disabled>Undo Changes</button>' +
        '<button type="button" class="btn btn--primary" id="prefs-save" disabled>Save</button>' +
        '<button type="button" class="btn" id="prefs-cancel" disabled>Cancel</button>' +
        '<span class="prefs__toolbar-spacer"></span>' +
        '<span class="prefs__toolbar-title" id="prefs-pane-title"></span>';
      prefs.insertBefore(tb, prefs.firstChild);
      $("#prefs-save").addEventListener("click", save);
      $("#prefs-cancel").addEventListener("click", cancel);
      $("#prefs-undo").addEventListener("click", undo);
    }
    const tabs = $("#prefs-tabs");
    if (tabs) tabs.addEventListener("click", (ev) => {
      const b = ev.target.closest(".prefs-tab");
      if (!b) return;
      switchTab(b.getAttribute("data-tab"));
    });
    const pane = $("#prefs-pane");
    if (pane) {
      pane.addEventListener("input", onField);
      pane.addEventListener("change", onField);
      pane.addEventListener("click", onPaneClick);
    }
    renderTabs();
    renderPane();
    updateToolbar();
  }

  function updateToolbar() {
    ["prefs-save", "prefs-cancel", "prefs-undo"].forEach((id) => {
      const b = document.getElementById(id);
      if (b) b.disabled = !S.dirty;
    });
    const t = $("#prefs-pane-title");
    if (t) t.textContent = tabInfo().label;
  }
  function markDirty() {
    S.dirty = true;
    updateToolbar();
  }
  function renderTabs() {
    const el = $("#prefs-tabs");
    if (!el) return;
    el.innerHTML = TABS.map((t) =>
      '<button type="button" class="prefs-tab" role="tab" data-tab="' + esc(t.key) + '" aria-selected="' + (t.key === S.tab ? "true" : "false") + '">' + esc(t.label) + "</button>"
    ).join("");
  }
  function switchTab(key) {
    if (!TABS.some((t) => t.key === key)) return;
    S.tab = key;
    S.selectedFilter = -1;
    renderTabs();
    renderPane();
    if (window.App && App.isAppActive && App.isAppActive("prefs")) App.setTitle(title());
  }
  function renderPane() {
    const el = $("#prefs-pane");
    if (!el || !S.working) return;
    el.scrollTop = 0;
    const fn = PANES[S.tab] || PANES.GENERAL;
    el.innerHTML = fn();
    updateToolbar();
  }

  function save() {
    const p = (window.MailStore && MailStore.prefs) || (window.MAIL_PREFS = window.MAIL_PREFS || {});
    // keep identity and account fields in step
    const ident = primaryIdentity();
    if (ident && ident._attrs) {
      ident._attrs.zimbraPrefFromAddress = S.working.account.email;
      ident._attrs.zimbraPrefFromDisplay = S.working.account.name;
      if (S.working.attrs.zimbraPrefReplyToAddress !== undefined) ident._attrs.zimbraPrefReplyToAddress = S.working.attrs.zimbraPrefReplyToAddress;
    }
    S.working.attrs.zimbraPrefMailTrustedSenderList = (S.working.trusted || []).join(",");
    if ((S.working.junkBlock || []).length || has("zimbraPrefJunkBlockList")) S.working.attrs.zimbraPrefJunkBlockList = (S.working.junkBlock || []).join(",");
    if ((S.working.junkAllow || []).length || has("zimbraPrefJunkAllowList")) S.working.attrs.zimbraPrefJunkAllowList = (S.working.junkAllow || []).join(",");
    p.attrs = clone(S.working.attrs);
    p.signatures = clone(S.working.signatures);
    p.identities = clone(S.working.identities);
    p.filterRules = clone(S.working.filterRules);
    p.filters = clone(S.working.filterRules);
    window.MAIL_PREFS = p;
    S.saved = clone(S.working);
    S.dirty = false;
    updateToolbar();
    renderPane();
    UI.toast("Preferences saved.");
  }
  function cancel() {
    S.working = clone(S.saved);
    S.dirty = false;
    clampSelections();
    renderPane();
    UI.toast("Changes canceled.");
  }
  function undo() {
    S.working = clone(S.saved);
    S.dirty = false;
    clampSelections();
    renderPane();
    UI.toast("Changes undone.");
  }
  function clampSelections() {
    if (S.selectedSig >= S.working.signatures.length) S.selectedSig = Math.max(0, S.working.signatures.length - 1);
    if (S.selectedFilter >= S.working.filterRules.length) S.selectedFilter = -1;
  }

  /* ---------- field binding ---------- */
  function onField(ev) {
    const el = ev.target;
    if (!el || !el.getAttribute) return;
    const role = el.getAttribute("data-role");
    if (role === "sig-select") {
      S.selectedSig = Number(el.value) || 0;
      renderPane();
      return;
    }
    if (el.hasAttribute("data-flt-sel")) {
      S.selectedFilter = Number(el.getAttribute("data-flt-sel"));
      return;
    }
    const bind = el.getAttribute("data-bind");
    if (bind) {
      const idx = bind.indexOf(":");
      const kind = idx >= 0 ? bind.slice(0, idx) : bind, key = idx >= 0 ? bind.slice(idx + 1) : "";
      const value = el.type === "checkbox" ? (el.checked ? "TRUE" : "FALSE") : el.value;
      const identIdx = el.getAttribute("data-ident-index");
      const ident = identIdx !== null ? (S.working.identities[Number(identIdx)] || primaryIdentity()) : primaryIdentity();
      const isPrimaryIdent = ident === primaryIdentity();
      if (kind === "identity") {
        if (!ident._attrs) ident._attrs = {};
        ident._attrs[key] = value;
        if (isPrimaryIdent && (has(key) || key === "zimbraPrefReplyToAddress" || key === "zimbraPrefReplyToEnabled" || key === "zimbraPrefSaveToSent")) {
          S.working.attrs[key] = value;
        }
        if (isPrimaryIdent && key === "zimbraPrefFromAddress") S.working.account.email = value;
      } else if (kind === "account") {
        if (key === "name") { S.working.account.name = value; ident._attrs.zimbraPrefFromDisplay = value; }
        else if (key === "email") {
          S.working.account.email = value;
          ident._attrs.zimbraPrefFromAddress = value;
        }
      } else if (kind === "sigName" || kind === "sigContent" || kind === "sigFormat") {
        const sig = S.working.signatures[S.selectedSig];
        if (sig) {
          if (!sig.content || !sig.content.length) sig.content = [{ type: "text/plain", _content: "" }];
          if (kind === "sigName") sig.name = value;
          else if (kind === "sigContent") sig.content[0]._content = value;
          else if (kind === "sigFormat") sig.content[0].type = value || "text/plain";
        }
      }
      markDirty();
      return;
    }
    if (el.hasAttribute("data-attr")) {
      const key = el.getAttribute("data-attr");
      let value;
      if (el.type === "checkbox") value = el.checked ? "TRUE" : "FALSE";
      else value = el.value;
      S.working.attrs[key] = value;
      if (key === "zimbraPrefReplyToAddress" || key === "zimbraPrefReplyToEnabled") {
        // mirror identity fields so Accounts stays in sync
        const ident = primaryIdentity();
        if (ident && ident._attrs) ident._attrs[key] = value;
      }
      markDirty();
    }
  }

  /* ---------- pane click actions ---------- */
  function onPaneClick(ev) {
    const b = ev.target.closest("[data-paction]");
    if (!b) return;
    const act = b.getAttribute("data-paction");
    const pane = $("#prefs-pane");
    const w = S.working;
    if (act === "stream-settings") { UI.toast("Activity Stream settings are not available in this snapshot."); return; }
    if (act === "goto-signatures") { switchTab("SIGNATURES"); return; }
    if (act === "goto-accounts") { switchTab("ACCOUNTS"); return; }
    if (act === "acct-add-external" || act === "acct-add-persona" || act === "acct-delete") {
      UI.toast(act === "acct-add-persona" ? "Personas are session-limited in this snapshot." : "External accounts are not available in this snapshot.");
      return;
    }
    if (act === "delegate-add" || act === "delegate-edit" || act === "delegate-remove") {
      UI.toast("Delegates are not available in this snapshot."); return;
    }
    if (act === "junk-block-add" || act === "junk-allow-add") {
      const listKey = act === "junk-block-add" ? "junkBlock" : "junkAllow";
      const input = pane.querySelector('[data-role="' + (act === "junk-block-add" ? "junk-block-input" : "junk-allow-input") + '"]');
      const items = String(input && input.value || "").split(/[,;\s]+/).map((x) => x.trim()).filter((x) => x && (x.indexOf("@") > 0 || /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(x)));
      if (!items.length) { UI.toast("Enter an email address or domain."); return; }
      items.forEach((x) => { if (w[listKey].length < 100 && !w[listKey].some((y) => y.toLowerCase() === x.toLowerCase())) w[listKey].push(x); });
      markDirty(); renderPane(); return;
    }
    if (act === "junk-block-remove" || act === "junk-allow-remove") {
      const sel = pane.querySelector('[data-list="' + (act === "junk-block-remove" ? "block" : "allow") + '"]');
      if (!sel) return;
      const vals = Array.from(sel.selectedOptions || []).map((o) => o.value);
      if (!vals.length) { UI.toast("Select an entry to remove."); return; }
      const listKey = act === "junk-block-remove" ? "junkBlock" : "junkAllow";
      w[listKey] = w[listKey].filter((x) => vals.indexOf(x) === -1);
      markDirty(); renderPane(); return;
    }
    if (act === "trusted-add") {
      const input = pane.querySelector('[data-role="trusted-input"]');
      const items = String(input && input.value || "").split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
      if (!items.length) { UI.toast("Enter an address or domain."); return; }
      items.forEach((x) => { if (!w.trusted.some((y) => y.toLowerCase() === x.toLowerCase())) w.trusted.push(x); });
      markDirty(); renderPane(); return;
    }
    if (act === "trusted-remove") {
      const sel = pane.querySelector('[data-list="trusted"]');
      const vals = Array.from((sel && sel.selectedOptions) || []).map((o) => o.value);
      if (!vals.length) { UI.toast("Select an entry to remove."); return; }
      w.trusted = w.trusted.filter((x) => vals.indexOf(x) === -1);
      markDirty(); renderPane(); return;
    }
    if (act === "sig-new") {
      const sig = { name: "New Signature", id: "sig-" + Date.now().toString(36), content: [{ type: "text/plain", _content: "" }] };
      w.signatures.push(sig);
      S.selectedSig = w.signatures.length - 1;
      markDirty(); renderPane(); return;
    }
    if (act === "sig-delete") {
      if (w.signatures.length <= 1) { UI.toast("At least one signature is required."); return; }
      w.signatures.splice(S.selectedSig, 1);
      S.selectedSig = Math.max(0, S.selectedSig - 1);
      markDirty(); renderPane(); return;
    }
    if (act === "sig-vcard") { UI.toast("No vCard attached."); return; }
    if (act === "flt-create" || act === "flt-edit") {
      openFilterDialog(act === "flt-edit" ? S.selectedFilter : -1);
      return;
    }
    if (act === "flt-delete") {
      if (S.selectedFilter < 0 || !w.filterRules[S.selectedFilter]) { UI.toast("Select a filter first."); return; }
      w.filterRules.splice(S.selectedFilter, 1);
      S.selectedFilter = -1;
      markDirty(); renderPane(); return;
    }
    if (act === "flt-run") {
      if (S.selectedFilter < 0 || !w.filterRules[S.selectedFilter]) { UI.toast("Select a filter first."); return; }
      UI.toast('Filter "' + w.filterRules[S.selectedFilter].name + '" run (session only).'); return;
    }
    if (act === "flt-up" || act === "flt-down") {
      const i = S.selectedFilter, j = act === "flt-up" ? i - 1 : i + 1;
      if (i < 0 || j < 0 || j >= w.filterRules.length) { UI.toast("Select a filter first."); return; }
      const t = w.filterRules[i]; w.filterRules[i] = w.filterRules[j]; w.filterRules[j] = t;
      S.selectedFilter = j; markDirty(); renderPane(); return;
    }
    if (act === "import-go") {
      const f = pane.querySelector("#pref-import-file");
      if (!f || !f.files || !f.files.length) { UI.toast("Choose a file to import."); return; }
      UI.toast("Import is not available in this snapshot."); return;
    }
    if (act === "export-go") { doExport(); return; }
    if (act === "cal-customize") { UI.toast("Work hours follow your time zone preferences."); return; }
    if (act === "share-go" || act === "share-find") { UI.toast("Folder sharing is not available in this snapshot."); return; }
    if (act === "shortcuts-print") { try { window.print(); } catch (e) {} return; }
  }

  function openFilterDialog(idx) {
    const w = S.working;
    const rule = idx >= 0 ? w.filterRules[idx] : null;
    const folders = (window.MailStore.catalog && MailStore.catalog.folders) || [];
    UI.dialog({
      title: rule ? "Edit Filter" : "Create Filter",
      body:
        '<div class="field"><label for="flt-name">Filter Name:</label><input id="flt-name" type="text" value="' + esc(rule ? rule.name : "") + '"></div>' +
        '<div class="field"><label for="flt-cond">Condition:</label><select id="flt-cond">' +
          [["from", "From"], ["subject", "Subject"], ["to", "To"]].map(([v, l]) => '<option value="' + v + '"' + (rule && rule.cond === v ? " selected" : "") + ">" + l + " contains</option>").join("") +
        "</select></div>" +
        '<div class="field"><label for="flt-text">Value:</label><input id="flt-text" type="text" value="' + esc(rule ? rule.text : "") + '"></div>' +
        '<div class="field"><label for="flt-act">Action:</label><select id="flt-act">' +
          [["move", "Move to folder"], ["tag", "Tag with"], ["read", "Mark as read"], ["flag", "Flag"]].map(([v, l]) => '<option value="' + v + '"' + (rule && rule.action === v ? " selected" : "") + ">" + l + "</option>").join("") +
        "</select></div>" +
        '<div class="field"><label for="flt-folder">Folder / Tag:</label><select id="flt-folder">' +
          folders.map((f) => '<option value="' + esc(f.id) + '"' + (rule && rule.folder === String(f.id) ? " selected" : "") + ">" + esc(f.label || f.name || f.id) + "</option>").join("") +
        "</select></div>",
      buttons: [
        { label: "Cancel" },
        { label: "Save", primary: true, onClick: (wrap) => {
          const name = (wrap.querySelector("#flt-name").value || "").trim();
          const text = (wrap.querySelector("#flt-text").value || "").trim();
          if (!name) { UI.toast("Enter a filter name."); return false; }
          if (!text) { UI.toast("Enter a value to match."); return false; }
          const obj = {
            name: name,
            cond: wrap.querySelector("#flt-cond").value,
            text: text,
            action: wrap.querySelector("#flt-act").value,
            folder: wrap.querySelector("#flt-folder").value,
            active: true
          };
          if (rule) w.filterRules[idx] = obj;
          else { w.filterRules.push(obj); S.selectedFilter = w.filterRules.length - 1; }
          markDirty(); renderPane();
          UI.toast("Filter saved (session only).");
        } }
      ]
    });
  }

  async function doExport() {
    const pane = $("#prefs-pane");
    const typeEl = pane && pane.querySelector('input[name="exp-type"]:checked');
    const type = typeEl ? typeEl.value : "account";
    try {
      let data, name;
      if (type === "contacts") {
        const c = await MailStore.loadContacts();
        data = { contacts: c.contacts, recent: c.recent || [], emailed: c.emailed };
        name = "contacts.json";
      } else if (type === "calendar") {
        data = { calendar: S.working.calendar || [] };
        name = "calendar.json";
      } else {
        data = { attrs: S.working.attrs, signatures: S.working.signatures, identities: S.working.identities, filterRules: S.working.filterRules };
        name = "account-preferences.json";
      }
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { try { URL.revokeObjectURL(a.href); } catch (e) {} if (a.parentNode) a.parentNode.removeChild(a); }, 1000);
      UI.toast("Export prepared: " + name);
    } catch (err) {
      console.error(err);
      UI.toast("Export failed.");
    }
  }

  /* ---------- panes ---------- */
  const PANES = {};

  PANES.GENERAL = function () {
    const tzOptions = [
      ["America/Anchorage", "GMT -09:00 Alaska"],
      ["America/Los_Angeles", "GMT -08:00 Pacific"],
      ["America/Denver", "GMT -07:00 Mountain"],
      ["America/Chicago", "GMT -06:00 Central"],
      ["America/New_York", "GMT -05:00 US/Canada Eastern"],
      ["UTC", "GMT +00:00 UTC"],
      ["Europe/London", "GMT +00:00 London"],
      ["Europe/Berlin", "GMT +01:00 Berlin"],
      ["Asia/Kolkata", "GMT +05:30 India"],
      ["Asia/Tokyo", "GMT +09:00 Tokyo"]
    ];
    return grp("Sign in",
      r("", radios("zimbraPrefClientType", [["advanced", "Classic"], ["modern", "Modern"]], "advanced") + ' <span class="pref-value">Layout</span>') +
      r("Language:", sel("zimbraPrefLocale", [["en_US", "English (United States)"], ["en_GB", "English (United Kingdom)"]], "en_US")) +
      r("Compose Direction:", sel("zimbraPrefComposeDirection", [["LTR", "Left to Right"], ["RTL", "Right to Left"]], "LTR")) +
      r("", chk("zimbraPrefShowComposeDirection", "Show direction buttons in compose toolbar", false)) +
      r("Font:", sel("zimbraPrefFontSize", [["normal", "Standard"], ["larger", "Larger"], ["smaller", "Smaller"]], "normal")) +
      r("Time Zone:", sel("zimbraPrefTimeZoneId", tzOptions, "America/New_York")) +
      r("Default Web App:", sel("zimbraPrefDefaultWebApp", [["", ""], ["preferred", "Wave Webmail"], ["html", "Standard (HTML)"]], ""))
    ) +
    grp("Searches",
      r("Search Folders:", chk("zimbraPrefIncludeSpamInSearch", "Include Spam Folder in Searches", false) +
        chk("zimbraPrefIncludeTrashInSearch", "Include Trash Folder in Searches", false) +
        chk("zimbraPrefIncludeSharedItemsInSearch", "Include Shared Items in Searches", false)) +
      r("Search Language:", chk("zimbraPrefShowSearchString", "Show advanced search language in search toolbar", false))
    ) +
    grp("Other",
      r("", chk("zimbraFeatureConfirmationPageEnabled", "Confirm Message Sent", false) +
        '<div class="pref-note">Show confirmation of successfully sent messages.</div>', true) +
      r("Scrolling:", num("zimbraPrefItemsPerVirtualPage", "50", 10, 500) + ' <span class="pref-value">items fetched when scrolling</span>') +
      r("Settings:", chk("zimbraPrefShowSelectionCheckbox", "Display checkboxes to select items in lists", false)) +
      r("Print Font Size:", sel("zimbraPrefDefaultPrintFontSize", [["10pt", "10pt"], ["12pt", "12pt"], ["14pt", "14pt"], ["16pt", "16pt"]], "12pt")) +
      r("Email Addresses:", chk("zimbraPrefShortEmailAddress", "Display names in place of email addresses when available", true))
    );
  };

  PANES.ACCOUNTS = function () {
    const w = S.working, primary = primaryIdentity(), a = primary._attrs || {};
    const ordered = [primary].concat(w.identities.filter((i) => i !== primary));
    const rows = ordered.map((ident) => {
      const ia = ident._attrs || {};
      const isPrimary = ident === primary;
      const name = identityLabel(ident);
      return "<tr><td>" + esc(name) + "</td><td>OK</td><td>" + esc(ia.zimbraPrefFromAddress || w.account.email) + "</td><td>" + (isPrimary ? "Primary" : "Persona") + "</td></tr>";
    }).join("");
    return grp("Accounts",
      '<table class="pref-table"><thead><tr><th>Account Name</th><th>Status</th><th>Email Address</th><th>Type</th></tr></thead>' +
      "<tbody>" + rows + "</tbody></table>" +
      '<div class="pref-actions">' +
        '<button type="button" class="btn btn--small" data-paction="acct-add-external">Add External Account</button>' +
        '<button type="button" class="btn btn--small" data-paction="acct-add-persona">Add Persona</button>' +
        '<button type="button" class="btn btn--small" data-paction="acct-delete">Delete</button>' +
      "</div>"
    ) +
    grp("Primary Account Settings",
      r("Email address:", '<input type="text" data-bind="account:email" value="' + esc(w.account.email) + '">') +
      r("Account Name:", '<input type="text" data-bind="account:name" value="' + esc(w.account.name) + '">')
    ) +
    grp("Settings for Sent Messages",
      r("From:", '<div><div class="pref-note">Choose what appears in the "From" field of email messages</div><select data-bind="identity:zimbraPrefFromAddress">' +
          '<option value="' + esc(a.zimbraPrefFromAddress || w.account.email) + '" selected>' + esc(a.zimbraPrefFromAddress || w.account.email) + "</option>" +
        "</select> " + idField("zimbraPrefFromDisplay") + "</div>", true) +
      r("Reply-to:", '<div><div class="pref-check"><input type="checkbox" data-bind="identity:zimbraPrefReplyToEnabled"' + (truthy(a.zimbraPrefReplyToEnabled) ? " checked" : "") + '> Set the "Reply-to" field of email messages to:</div>' +
        '<div class="pref-inline"><input type="text" data-bind="identity:zimbraPrefReplyToDisplay" value="' + esc(a.zimbraPrefReplyToDisplay || "") + '" aria-label="Reply-to name"><input type="text" data-bind="identity:zimbraPrefReplyToAddress" value="' + esc(a.zimbraPrefReplyToAddress || "") + '" aria-label="Reply-to email"></div></div>', true) +
      r("Signature:", '<button type="button" class="btn btn--small" data-paction="goto-signatures">Manage your signatures ...</button>') +
      r("Delegates:", '<div class="pref-note">The following users have delegated authority to this account</div>' +
        '<table class="pref-table"><thead><tr><th>Name</th><th>Type</th></tr></thead><tbody><tr><td colspan="2">No results found.</td></tr></tbody></table>' +
        '<div class="pref-actions">' +
          '<button type="button" class="btn btn--small" data-paction="delegate-add">Add Delegate</button>' +
          '<button type="button" class="btn btn--small" data-paction="delegate-edit">Edit Permissions</button>' +
          '<button type="button" class="btn btn--small" data-paction="delegate-remove">Remove</button>' +
        "</div>", true) +
      r("Delegate Send Settings:", radios("zimbraPrefDelegatedSendSaveTarget", [
        ["owner", "Save a copy of sent messages to my Sent folder"],
        ["sender", "Save a copy of sent messages to delegate’s Sent folder"],
        ["both", "Save a copy of sent messages to delegate’s Sent folder and my Sent folder"],
        ["none", "Don’t save a copy of sent messages"]
      ], "owner"), true)
    );
  };

  function popSinceLabel() {
    const raw = cur("zimbraPrefPop3DownloadSince", "");
    const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(raw);
    if (!m) return "";
    const dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
    const p = (n) => String(n).padStart(2, "0");
    let hr = dt.getHours();
    const ampm = hr >= 12 ? "PM" : "AM";
    hr = hr % 12 || 12;
    return p(dt.getMonth() + 1) + "/" + p(dt.getDate()) + "/" + String(dt.getFullYear()).slice(-2) + " at " + hr + ":" + p(dt.getMinutes()) + " " + ampm;
  }

  PANES.MAIL = function () {
    const w = S.working;
    const mgBlock = w.junkBlock, mgAllow = w.junkAllow || (w.junkAllow = []);
    return grp("Displaying Messages",
      r("Check New Mail:", sel("zimbraPrefMailPollingInterval", [["1m", "1 minute"], ["5m", "5 minutes"], ["15m", "15 minutes"], ["30m", "30 minutes"], ["1h", "1 hour"]], "5m")) +
      r("Display Mail:", radios("zimbraPrefMessageViewHtmlPreferred", [["TRUE", "As HTML (when possible)"], ["FALSE", "As Text"]], "TRUE")) +
      r("Message Preview:", chk("zimbraPrefShowFragments", "Display snippets of messages in email list", true) + chk("zimbraPrefOpenMailInNewWindow", "Double-click opens message in new window", false) + chk("zimbraPrefDisplayTimeInMailList", "Always display received time in email list", false)) +
      r("Images:", chk("zimbraPrefDisplayExternalImages", "Display external images automatically in HTML Email", false)) +
      r("Reading Pane:", radios("zimbraPrefMarkMsgRead", [["0", "Mark messages in reading pane as read immediately"], ["1", "Mark messages in reading pane as read after seconds"], ["-1", "Do not mark messages in the reading pane as read"]], "0") +
        '<div class="pref-inline"><input type="number" data-attr="zimbraPrefMarkMsgReadSeconds" value="' + esc(cur("zimbraPrefMarkMsgReadSeconds", "5")) + '" min="1" max="60" style="width:60px"> <span class="pref-value">seconds</span></div>') +
      r("Message Selection:", radios("zimbraPrefMailSelectAfterDelete", [
        ["next", "Select message below the deleted or moved message"],
        ["previous", "Select message above the deleted or moved message"],
        ["adaptive", "Select next message based on previous selections (moving up or down)"]
      ], "next")) +
      r("Message Color:", chk("zimbraPrefColorMessagesEnabled", "Set color of messages and conversations according to tag color.", false)) +
      r("Default Mail Search:", txt("zimbraPrefMailInitialSearch", "in:inbox", "", 30))
    ) +
    grp("Receiving Messages",
      r("Message Arrival:", '<div><span class="pref-value">Forward a copy to:</span> <input type="text" data-attr="zimbraPrefMailForwardingAddress" value="' + esc(cur("zimbraPrefMailForwardingAddress", "")) + '"></div>' +
        '<div style="margin-top:4px">' + chk("zimbraPrefMailLocalDeliveryDisabled", "Remove local copy of message", false) + "</div>" +
        '<div><span class="pref-value">Send a notification message to:</span> <input type="text" data-attr="zimbraPrefMailNotificationAddress" value="' + esc(cur("zimbraPrefMailNotificationAddress", "")) + '"></div>', true) +
      r("Arrival Notifications:", chk("zimbraPrefMailToasterEnabled", "Show a popup notification", false)) +
      r("Notification Folders:", radios("zimbraPrefShowAllNewMailNotifications", [["FALSE", "Display notifications for new messages in Inbox"], ["TRUE", "Display notifications for new messages in any folder"]], "FALSE")) +
      r("Read Receipt:", '<div class="pref-note">When I receive a request for a read receipt:</div>' +
        radios("zimbraPrefMailSendReadReceipts", [["NEVER", "Never send a read receipt"], ["ALWAYS", "Always send a read receipt"], ["prompt", "Ask me"]], "prompt"), true) +
      r("Messages from me:", '<div class="pref-note">When I receive a message originally sent by me:</div>' +
        radios("zimbraPrefMessagesFromMe", [["inbox", "Place in Inbox"], ["inboxToCc", "Place in Inbox if I’m in To: or Cc:"], ["discard", "Discard message automatically"]], "inbox"), true) +
      r("Duplicate Messages:", chk("zimbraPrefMessageIdDedupingEnabled", "Automatically delete duplicate copies of the same message when received", true))
    ) +
    grp("Composing Messages",
      r("Compose:", radios("zimbraPrefComposeFormat", [["html", "As HTML"], ["text", "As Text"]], "html")) +
      r("Font:", sel("zimbraPrefHtmlEditorDefaultFontFamily", [["arial, helvetica, sans-serif", "Sans Serif"], ["times new roman, serif", "Serif"], ["courier new, monospace", "Monospace"]], "arial, helvetica, sans-serif") +
        ' Size: ' + sel("zimbraPrefHtmlEditorDefaultFontSize", [["10pt", "10pt"], ["12pt", "12pt"], ["14pt", "14pt"], ["18pt", "18pt"]], "12pt") +
        ' Color: <input type="text" data-attr="zimbraPrefHtmlEditorDefaultFontColor" value="' + esc(cur("zimbraPrefHtmlEditorDefaultFontColor", "#000000")) + '" style="width:90px">') +
      r("Settings:", chk("zimbraPrefAutoSaveDraftInterval", "Automatically save drafts of messages while you are composing", false) +
        chk("zimbraPrefForwardReplyInOriginalFormat", "Reply/Forward using format of the original message", true) +
        chk("zimbraPrefComposeInNewWindow", "Always compose in new window", false) +
        chk("zimbraPrefSaveToSent", "Save a copy to Sent folder", true) +
        chk("zimbraPrefMailRequestReadReceipts", "Always request read receipt", false) +
        chk("zimbraPrefMandatorySpellCheckEnabled", "Mandatory spellcheck before sending a message.", false) +
        chk("zimbraPrefUseSendMsgShortcut", "Use keyboard shortcut Ctrl+Enter to send message", true) +
        chk("zimbraPrefTabInEditorEnabled", "Pressing the Tab key enters a tab in the editor (rather than moving focus)", false)) +
      r("Email Reply:", sel("zimbraPrefReplyIncludeOriginalText", [["includeBody", "Include original message"], ["doNotInclude", "Do not include original message"]], "includeBody") +
        chk("zimbraPrefReplyUsePrefix", "Use prefix", false) + chk("zimbraPrefReplyIncludeHeaders", "Include headers", true)) +
      r("Email Forwarding:", sel("zimbraPrefForwardIncludeOriginalText", [["includeBody", "Include original message"], ["doNotInclude", "Do not include original message"]], "includeBody") +
        chk("zimbraPrefForwardUsePrefix", "Use prefix", false) + chk("zimbraPrefForwardIncludeHeaders", "Include headers", true)) +
      r("Prefix:", '<div class="pref-note">Prefix included text messages with:</div>' +
        chk("zimbraPrefPrefixGt", "&gt;", truthy(cur("zimbraPrefForwardReplyPrefixChar", ">")) && cur("zimbraPrefForwardReplyPrefixChar", ">") === ">") + chk("zimbraPrefPrefixBar", "|", cur("zimbraPrefForwardReplyPrefixChar", ">") === "|") +
        ' ' + txt("zimbraPrefForwardReplyPrefixChar", ">", "", 3), true) +
      r("", '<span class="pref-note">Additional composing options can be set on the Accounts Page</span>')
    ) +
    grp("Junk Mail Options",
      r("Block messages from:", '<select multiple size="5" class="pref-listbox" data-list="block">' + mgBlock.map((x) => '<option value="' + esc(x) + '">' + esc(x) + "</option>").join("") + "</select>" +
        '<div class="pref-inline"><input type="text" data-role="junk-block-input" placeholder="Email address"><button type="button" class="btn btn--small" data-paction="junk-block-add">Add</button><button type="button" class="btn btn--small" data-paction="junk-block-remove">Remove</button></div>' +
        '<div class="pref-note">' + mgBlock.length + " of 100 used.</div>", true) +
      r("Allow messages from:", '<select multiple size="10" class="pref-listbox" data-list="allow">' + mgAllow.map((x) => '<option value="' + esc(x) + '">' + esc(x) + "</option>").join("") + "</select>" +
        '<div class="pref-inline"><input type="text" data-role="junk-allow-input" placeholder="Email address or domain"><button type="button" class="btn btn--small" data-paction="junk-allow-add">Add</button><button type="button" class="btn btn--small" data-paction="junk-allow-remove">Remove</button></div>' +
        '<div class="pref-note">' + mgAllow.length + " of 100 used.</div>", true)
    ) +
    grp("Access from Other Mail Clients",
      r("When messages are accessed via POP", "") +
      r("Message Downloads:", radios("zimbraPrefPop3DownloadOption", [["all", "Download all mail, including old mail"], ["new", "Only download new mail beginning now"]], "new") +
        '<div class="pref-value">Current value is to only download mail that has arrived after ' + esc(popSinceLabel()) + '.</div>', true) +
      r("Incoming Junk Messages:", chk("zimbraPrefPop3IncludeSpam", "Include Junk folder messages", false)) +
      r("Incoming Deleted Messages:", radios("zimbraPrefPop3DeleteOption", [
        ["delete", "Completely remove the incoming Deleted messages. This is the Standard behavior for POP3."],
        ["trash", "Move incoming Deleted messages to the Trash, and mark them as read."],
        ["markRead", "Mark all incoming messages as read, and leave the incoming Deleted messages in the Inbox."],
        ["leave", "Leave incoming Deleted messages in the Inbox."]
      ], "delete"), true)
    );
  };

  PANES.CALENDAR = function () {
    const tzOptions = [
      ["America/New_York", "GMT -05:00 US/Canada Eastern"],
      ["America/Chicago", "GMT -06:00 Central"],
      ["America/Denver", "GMT -07:00 Mountain"],
      ["America/Los_Angeles", "GMT -08:00 Pacific"],
      ["America/Anchorage", "GMT -09:00 Alaska"],
      ["UTC", "GMT +00:00 UTC"],
      ["Europe/London", "GMT +00:00 London"],
      ["Europe/Berlin", "GMT +01:00 Berlin"],
      ["Asia/Tokyo", "GMT +09:00 Tokyo"]
    ];
    const tz = cur("zimbraPrefTimeZoneId", "America/New_York");
    const tzLabel = (tzOptions.find((x) => x[0] === tz) || tzOptions[0])[1];
    const minutes = (attr, def) => {
      const raw = cur(attr, def);
      const m = /^(\d+)m$/.exec(raw);
      if (m) return m[1];
      return /^\d+$/.test(raw) ? raw : String(def);
    };
    const hiddenTz = '<input type="hidden" data-attr="zimbraPrefTimeZoneId" value="' + esc(tz) + '">';
    const workDays = [["Sun", "zimbraPrefCalendarWorkDaySun", false], ["Mon", "zimbraPrefCalendarWorkDayMon", true], ["Tue", "zimbraPrefCalendarWorkDayTue", true], ["Wed", "zimbraPrefCalendarWorkDayWed", true], ["Thu", "zimbraPrefCalendarWorkDayThu", true], ["Fri", "zimbraPrefCalendarWorkDayFri", true], ["Sat", "zimbraPrefCalendarWorkDaySat", false]];
    return grp("General",
      r("Default View:", sel("zimbraPrefCalendarInitialView", [["day", "Day View"], ["workWeek", "Work Week View"], ["week", "Week View"], ["month", "Month View"], ["list", "List View"]], "workWeek")) +
      r("Start week on:", sel("zimbraPrefCalendarFirstDayOfWeek", [["0", "Sunday"], ["1", "Monday"], ["2", "Tuesday"], ["3", "Wednesday"], ["4", "Thursday"], ["5", "Friday"], ["6", "Saturday"]], "0")) +
      r("Default appointment visibility:", sel("zimbraPrefCalendarApptVisibility", [["public", "Public"], ["private", "Private"]], "public")) +
      r("", chk("zimbraPrefCalendarAlwaysShowMiniCal", "Always show the mini-calendar", false) +
        chk("zimbraPrefShowCalendarWeek", "Show Calendars with week numbers", false) +
        chk("zimbraPrefCalendarAutoAddInvites", "Automatically add received appointments to calendar", true) +
        chk("zimbraPrefCalendarShowDeclinedMeetings", "Show declined meetings", true), true) +
      r("Invitation Response:", chk("zimbraPrefDeleteInviteOnReply", "Delete invite on reply", true)) +
      r("Forward Invites:", '<div class="pref-inline"><span class="pref-note">For my shared default Calendar forward my invites to</span> <input type="text" data-attr="zimbraPrefCalendarForwardInvitesTo" value="' + esc(cur("zimbraPrefCalendarForwardInvitesTo", "")) + '"> </div>', true) +
      r("Show reminders:", chk("zimbraPrefCalendarReminderNever", "Never", false) +
        chk("zimbraPrefCalendarShowPastDueReminders", "Show reminders for past-due meetings", true) +
        chk("zimbraPrefCalendarReminderSoundsEnabled", "Play a sound (requires QuickTime or Windows Media plugin)", true) +
        chk("zimbraPrefCalendarReminderFlashTitle", "Flash the browser title", true) +
        chk("zimbraPrefCalendarToasterEnabled", "Show a popup notification", false), true) +
      r("Default appointment duration:", '<input type="number" data-attr="zimbraPrefCalendarDefaultApptDuration" min="15" step="15" value="' + esc(minutes("zimbraPrefCalendarDefaultApptDuration", 60)) + '" style="width:60px"> <span class="pref-value">minutes</span>') +
      r("Calendar scaling:", '<input type="number" data-attr="zimbraPrefCalendarViewTimeInterval" min="15" step="15" value="30" style="width:60px"> <span class="pref-value">minutes</span>')
    ) +
    grp("Work week and hours",
      r("Work week:", workDays.map(([label, attr, def]) => chk(attr, label, def)).join("")) +
      r("Work hours:", '<div class="pref-inline">' +
        (() => {
          const mode = cur("zimbraPrefCalendarWorkingHoursMode", "normal");
          const opt = (val, label) => '<label class="pref-radio"><input type="radio" name="rg-zimbraPrefCalendarWorkingHoursMode" data-attr="zimbraPrefCalendarWorkingHoursMode" value="' + val + '"' + (mode === val ? " checked" : "") + "> " + label + "</label>";
          return opt("normal", "Normal") + " to " + opt("custom", "Custom") + ' <button type="button" class="btn btn--small" data-paction="cal-customize">Customize</button>';
        })() + "</div>", true) +
      r("", '<div class="pref-note">The timings follow your time zone preferences.<br>Your preferred time zone is : ' + esc(tzLabel) + "</div>" + hiddenTz, true)
    ) +
    grp("Creating Appointments",
      r("Default calendar:", sel("zimbraPrefDefaultCalendarId", [["10", "Calendar"]], "10")) +
      r("QuickAdd Dialog :", chk("zimbraPrefCalendarUseQuickAdd", "Use the QuickAdd dialog when creating new appointments", true)) +
      r("Time Zones:", chk("zimbraPrefUseTimeZoneListInCalendar", "Show time zone for the start and end time when creating an appointment", false))
    ) +
    grp("Permissions",
      '<div class="pref-note">Note: Users provided below must be on this mail system (' + esc((S.working.account.email || "wavecable.com").split("@")[1] || "wavecable.com") + '). You may use the full email address, or just the username.</div>' +
      r("Free / Busy:", radios("zimbraPrefCalendarFreeBusy", [
        ["pub", "Allow both internal and external users to see my free/busy information"],
        ["all", "Allow only users of internal domains to see my free/busy information"],
        ["dom", "Allow only users of my domain to see my free/busy information"],
        ["none", "Don’t let anyone see my free/busy information"],
        ["usr", "Allow only the following internal users to see my free/busy information:"]
      ], "pub") + '<div><textarea data-attr="zimbraPrefCalendarFreeBusyACLUsers" rows="2" cols="34" aria-label="Free/busy users">' + esc(cur("zimbraPrefCalendarFreeBusyACLUsers", "")) + "</textarea></div>", true) +
      r("Invites:", radios("zimbraPrefCalendarInvite", [
        ["pub", "Allow both internal and external users to invite me to meetings"],
        ["all", "Allow only internal users to invite me to meetings"],
        ["none", "Don’t let anyone invite me to meetings"],
        ["usr", "Allow only the following internal users to invite me to meetings:"]
      ], "pub") + '<div><textarea data-attr="zimbraPrefCalendarInviteACLUsers" rows="2" cols="34" aria-label="Invite users">' + esc(cur("zimbraPrefCalendarInviteACLUsers", "")) + "</textarea></div>", true) +
      r("", chk("zimbraPrefCalendarSendInviteDeniedAutoReply", "Send auto-reply to users who are denied from inviting me", false), true)
    ) +
    grp("Apple iCal",
      '<div class="pref-note">Note: Apple iCal can be configured to access your Calendars using the CalDAV protocol. When this preference is enabled, shared calendars are displayed in the iCal account’s Delegation tab so you can delegate access to your Calendars to other users.</div>' +
      r("", chk("zimbraPrefAppleIcalDelegationEnabled", "Enable delegation for Apple iCal CalDAV client", false), true)
    );
  };

  PANES.TASKS = function () {
    return grp("Task Options",
      r("Reading Pane:", sel("zimbraPrefTasksReadingPaneLocation", [["off", "Off"], ["bottom", "At the bottom"], ["right", "At the right"]], "right")) +
      r("Completed Tasks:", chk("zimbraPrefShowCompletedTasksInList", "Show completed tasks until the next day", true))
    );
  };

  PANES.FILTERS = function () {
    const w = S.working, rules = w.filterRules;
    const rowsHtml = rules.length
      ? rules.map((r0, i) =>
          '<tr><td><input type="radio" name="flt-sel" data-flt-sel="' + i + '"' + (S.selectedFilter === i ? " checked" : "") + "></td>" +
          "<td>" + esc(r0.name || "") + "</td><td>" + esc((r0.cond || "from") + " contains " + (r0.text || "")) + "</td><td>" +
          esc(r0.action + (r0.folder ? " → " + r0.folder : "")) + "</td></tr>").join("")
      : '<tr><td colspan="4">No results found.</td></tr>';
    return '<div class="pref-note">Note: Changes to filter rules are saved immediately.</div>' +
      grp("Activity Stream Filters",
        '<div class="pref-actions"><button type="button" class="btn btn--small" data-paction="stream-settings">Activity Stream Settings</button></div>' +
        '<div class="pref-note">Rules may be set so when you receive less important messages, they are moved out of your Inbox and into an Activity Stream folder that you can check at your convenience.</div>'
      ) +
      '<div class="pref-group"><div class="pref-group__title">Incoming Message Filters <span class="pref-group__title-alt">Outgoing Message Filters</span></div>' +
        '<div class="pref-actions">' +
          '<button type="button" class="btn btn--small" data-paction="flt-create">Create Filter</button>' +
          '<button type="button" class="btn btn--small" data-paction="flt-edit">Edit Filter</button>' +
          '<button type="button" class="btn btn--small" data-paction="flt-delete">Delete Filter</button>' +
          '<button type="button" class="btn btn--small" data-paction="flt-run">Run Filter</button>' +
        "</div>" +
        '<div class="pref-subtitle">Active Filters</div>' +
        (rules.length
          ? '<table class="pref-table"><thead><tr><th></th><th>Filter Name</th><th>Conditions</th><th>Actions</th></tr></thead><tbody>' + rowsHtml + "</tbody></table>"
          : '<div class="pref-note">No results found.</div>') +
        '<div class="pref-actions">' +
          '<button type="button" class="btn btn--small" data-paction="flt-create">Add</button>' +
          '<button type="button" class="btn btn--small" data-paction="flt-delete">Remove</button>' +
          '<button type="button" class="btn btn--small" data-paction="flt-up">Move Up</button>' +
          '<button type="button" class="btn btn--small" data-paction="flt-down">Move Down</button>' +
        "</div>" +
      "</div>" +
      grp("Available Filters", "");
  };

  PANES.SIGNATURES = function () {
    const w = S.working;
    const sig = w.signatures[S.selectedSig] || w.signatures[0];
    const fmt = (sig && sig.content && sig.content[0] && sig.content[0].type) || "text/plain";
    const content = (sig && sig.content && sig.content[0] && sig.content[0]._content) || "";
    const primary = primaryIdentity();
    const ordered = [primary].concat(w.identities.filter((i) => i !== primary));
    const sigOpts = w.signatures.map((s) => [s.id, s.name || "(unnamed)"]);
    const sigSelect = (ident, attr) => {
      const ia = ident._attrs || {};
      const current = ia[attr] || "";
      const hasCurrent = w.signatures.some((s) => String(s.id) === String(current));
      const idx = w.identities.indexOf(ident);
      return '<select data-bind="identity:' + esc(attr) + '" data-ident-index="' + idx + '">' +
        '<option value=""' + (hasCurrent ? "" : " selected") + ">No signature</option>" +
        sigOpts.map(([id, name]) => '<option value="' + esc(id) + '"' + (hasCurrent && String(current) === String(id) ? " selected" : "") + ">" + esc(name) + "</option>").join("") +
        "</select>";
    };
    const identRows = ordered.map((ident) => {
      const label = identityLabel(ident);
      return "<tr><td>" + esc(label) + ":</td><td>" + sigSelect(ident, "zimbraPrefDefaultSignatureId") + "</td><td>" + sigSelect(ident, "zimbraPrefForwardReplySignatureId") + "</td></tr>";
    }).join("");
    return grp("Signatures",
      r("", '<select data-role="sig-select">' + w.signatures.map((s, i) => '<option value="' + i + '"' + (i === S.selectedSig ? " selected" : "") + ">" + esc(s.name || "(unnamed)") + "</option>").join("") + "</select>") +
      r("Name:", '<input type="text" data-bind="sigName" value="' + esc(sig ? sig.name : "") + '">') +
      r("", '<select data-bind="sigFormat"><option value="text/plain"' + (fmt === "text/plain" ? " selected" : "") + '>Format As Plain Text</option><option value="text/html"' + (fmt === "text/html" ? " selected" : "") + '>Format As HTML</option></select>') +
      r("", '<textarea data-bind="sigContent" rows="5" style="width:min(620px,100%)" aria-label="Signature text">' + esc(content) + "</textarea>", true) +
      r("", '<div class="pref-actions"><button type="button" class="btn btn--small" data-paction="sig-new">New Signature</button><button type="button" class="btn btn--small" data-paction="sig-delete">Delete</button></div>') +
      r("Attach Contact as vCard:", '<button type="button" class="btn btn--small" data-paction="sig-vcard">Browse...</button> <button type="button" class="btn btn--small" data-paction="sig-vcard">Clear</button>')
    ) +
    grp("Using Signatures",
      '<table class="pref-table"><thead><tr><th></th><th>New Messages</th><th>Replies &amp; Forwards</th></tr></thead><tbody>' + identRows + "</tbody></table>" +
      r("Signature Placement:", radios("zimbraPrefMailSignatureStyle", [["outlook", "Above included messages"], ["standard", "Below included messages"]], "outlook"), true)
    );
  };

  PANES.OUTOFOFFICE = function () {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const today = pad(d.getMonth() + 1) + "/" + pad(d.getDate()) + "/" + d.getFullYear();
    return grp("Out of Office",
      r("Out of Office:", radios("zimbraPrefOutOfOfficeReplyEnabled", [["FALSE", "Do not send auto replies"], ["TRUE", "Send auto-reply message"]], "FALSE")) +
      r("Auto-Reply Message:", '<textarea data-attr="zimbraPrefOutOfOfficeReply" rows="4" style="width:min(520px,100%)" aria-label="Auto-reply message">' + esc(cur("zimbraPrefOutOfOfficeReply", "")) + "</textarea>", true) +
      r("External Senders:", sel("zimbraPrefExternalSendersType", [["ALL", "Send standard auto-reply message"], ["INTERNAL", "Send auto-reply message to internal senders"], ["EXTERNAL", "Send auto-reply message to external senders"]], "ALL")) +
      r("Time Period:", chk("zimbraPrefOutOfOfficeTimeRangeEnabled", "Send auto-replies during the following time period:", false) +
        '<div class="pref-inline"><span>Start:</span> ' + txt("zimbraPrefOutOfOfficeFromDate", today, "mm/dd/yyyy", 12) +
          ' ' + txt("zimbraPrefOutOfOfficeFromTime", "Midnight", "time", 9) + "</div>" +
        '<div class="pref-inline">' + chk("zimbraPrefOutOfOfficeAllDay", "All Day", true) + "</div>" +
        '<div class="pref-inline"><span>End:</span> ' + txt("zimbraPrefOutOfOfficeUntilDate", today, "mm/dd/yyyy", 12) +
          ' ' + txt("zimbraPrefOutOfOfficeUntilTime", "11:59 PM", "time", 9) + "</div>", true) +
      r("Calendar Appointment:", '<div class="pref-inline">' + chk("zimbraPrefOutOfOfficeAppointment", "Create appointment and display as:", false) +
        ' ' + sel("zimbraPrefOutOfOfficeAppointmentStatus", [["Out of Office", "Out of Office"], ["Busy", "Busy"], ["Auto Reply", "Auto Reply"]], "Out of Office") + "</div>", true)
    );
  };

  PANES.TRUSTED_ADDR = function () {
    const w = S.working;
    return grp("Trusted Addresses / Domains",
      '<div class="pref-note">Mail from these addresses or domains will be considered trusted and images will automatically be displayed.</div>' +
      r("", '<div class="pref-actions"><input type="text" data-role="trusted-input" placeholder="Email address or domain"><button type="button" class="btn btn--small" data-paction="trusted-add">Add</button></div>') +
      r("", '<div class="pref-inline"><select multiple size="10" class="pref-listbox" data-list="trusted" style="min-width:320px">' +
        w.trusted.map((x) => '<option value="' + esc(x) + '">' + esc(x) + "</option>").join("") + "</select>" +
        '<button type="button" class="btn btn--small" data-paction="trusted-remove">Remove</button></div>', true) +
      r("", '<div class="pref-note">' + w.trusted.length + " of 500 used.</div>")
    );
  };

  PANES.CONTACTS = function () {
    return grp("Options",
      r("Settings:", chk("zimbraPrefAutoAddAddressEnabled", 'Add new contacts to "Emailed Contacts"', true)) +
      r("Autocomplete:", chk("zimbraPrefSharedAddrBookAutoCompleteEnabled", "Include addresses in shared contacts", false) +
        chk("zimbraPrefAutoCompleteQuickCompletionOnComma", "Select autocomplete match when a comma is typed", true))
    );
  };

  PANES.IMPORT_EXPORT = function () {
    return grp("Import",
      r("File:", '<input type="file" id="pref-import-file">') +
      r("Destination:", sel("zimbraPrefImportDestination", [["all", "All folders"]], "all")) +
      r("", '<button type="button" class="btn btn--small" data-paction="import-go">Import</button>')
    ) +
    grp("Export",
      r("Type:", '<div class="pref-radio-group">' +
        '<label class="pref-radio"><input type="radio" name="exp-type" value="account" checked> Account</label>' +
        '<label class="pref-radio"><input type="radio" name="exp-type" value="calendar"> Calendar</label>' +
        '<label class="pref-radio"><input type="radio" name="exp-type" value="contacts"> Contacts</label></div>') +
      r("", '<div class="pref-note">All account data can be exported to a "Tar-GZipped" (.tgz) format which can be imported back into the system.</div>') +
      r("Source:", sel("zimbraPrefExportSource", [["all", "All folders"]], "all")) +
      r("", chk("zimbraPrefExportAdvanced", "Advanced settings", false)) +
      r("", '<button type="button" class="btn btn--small" data-paction="export-go">Export</button>')
    );
  };

  PANES.SHARING = function () {
    const emptyTable = (cols) => '<table class="pref-table"><thead><tr>' + cols.map((c) => "<th>" + c + "</th>").join("") +
      '</tr></thead><tbody><tr><td colspan="' + cols.length + '">No results found.</td></tr></tbody></table>';
    return '<div class="pref-note">Note: Changes to shares are saved immediately.</div>' +
      grp("Folders that have been shared with me but not yet accepted",
        '<div class="pref-note">Folders that have been shared with me but not yet accepted</div>' +
        r("", radios("zimbraPrefSharedFolderFilterMode", [["group", "Show folders shared with me through a distribution list"], ["user", "Show folders shared with me by the following user:"]], "group")) +
        r("", '<input type="text" data-attr="zimbraPrefSharedFolderFilterUser" value="' + esc(cur("zimbraPrefSharedFolderFilterUser", "")) + '" aria-label="User email">') +
        r("", '<div class="pref-actions"><button type="button" class="btn btn--small" data-paction="share-find">Find Shares</button></div>') +
        emptyTable(["Owner", "Item Type", "Role", "Actions", "With"])
      ) +
      grp("Folders shared with me that I have accepted",
        '<div class="pref-note">Folders shared with me that I have accepted</div>' +
        emptyTable(["Owner", "Item Type", "Role", "Folder", "With"])
      ) +
      grp("Folders shared by me",
        '<div class="pref-note">Folders shared by me</div>' +
        emptyTable(["With", "Item Type", "Role", "Actions"])
      ) +
      grp("Share A Folder",
        '<div class="pref-note">To share a folder, choose the type and then press the "Share" button.</div>' +
        r("Folder type:", sel("zimbraPrefShareFolderType", [["mail", "Mail Folder"], ["calendar", "Calendar"], ["contacts", "Address Book"]], "mail") +
          ' <button type="button" class="btn btn--small" data-paction="share-go">Share</button>')
      );
  };

  PANES.NOTIFICATIONS = function () {
    return grp("Notifications By Email",
      r("Notify:", txt("zimbraPrefNotificationEmailAddress", "", "e.g. bob@example.com", 30))
    );
  };

  PANES.PREF_ZIMLETS = function () {
    return grp("Webapps",
      '<div class="pref-note">Webapps are add-on applications that enhance the functionality of your client. This table allows you to enable or disable individual webapps.</div>' +
      '<table class="pref-table"><thead><tr><th>Active</th><th>Name</th><th>Description</th></tr></thead><tbody>' +
        '<tr><td><input type="checkbox" data-role="zimlet" data-zimlet="search-highlighter" checked></td><td>Search Highlighter</td><td>After a mail search, this Zimlet highlights Search terms with yellow color.</td></tr>' +
        '<tr><td><input type="checkbox" data-role="zimlet" data-zimlet="set-default-client" checked></td><td>Set default client</td><td>Allow admin to Enable/Disable switching between Classic UI to modern UI.</td></tr>' +
      "</tbody></table>"
    );
  };

  PANES.SHORTCUTS = function () {
    const groups = window.WAVE_SHORTCUTS || [];
    return '<div class="pref-group"><div class="pref-group__title">' + esc(appName()) + " Keyboard Shortcuts" +
      ' <button type="button" class="btn btn--small shortcut-print" data-paction="shortcuts-print" style="float:right">Print</button></div>' +
      '<div class="ZmShortcutList">' +
      groups.map((g) =>
        '<dl class="shortcutListMap"><lh class="pref-subtitle">' + esc(g.title) + "</lh>" +
        (g.rows || []).map((row) =>
          '<dt><span class="shortcut-key">' + esc(row.key) + "</span></dt><dd>" + esc(row.desc) + "</dd>"
        ).join("") + "</dl>"
      ).join("") +
      "</div></div>";
  };

  /* ---------- app API ---------- */
  function title() { return appName() + ": Preferences: " + tabInfo().label; }
  function onShow() { init(); document.title = title(); }
  function refresh() { if (!S.booted) init(); renderTabs(); renderPane(); }

  return {
    init: init,
    title: title,
    onShow: onShow,
    refresh: refresh,
    state: S,
    switchTab: switchTab
  };
})();

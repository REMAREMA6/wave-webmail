/* Wave Contacts application — address book lists, contact details, contact create/edit/
 * delete/move, contact search and contact-group dialog (session mutations). */
window.ContactsApp = (function () {
  "use strict";
  const $ = UI.$, $$ = UI.$$, esc = UI.esc;
  const I = window.ICONS;

  const S = {
    ready: false,
    loading: null,
    lists: {
      "7": { id: "7", label: "Contacts", icon: "contacts", rows: [] },
      "258": { id: "258", label: "addressbook", icon: "contacts", rows: [] },
      "257": { id: "257", label: "RecentAddresses", icon: "recent", rows: [] },
      "-18": { id: "-18", label: "Distribution Lists", icon: "folder", rows: [] },
      "13": { id: "13", label: "Emailed Contacts", icon: "personCard", rows: [] },
      "3": { id: "3", label: "Trash", icon: "trashCan", rows: [] }
    },
    folderId: "7",
    alpha: "All",
    selectedId: null,
    mode: "list",          // list | edit | new
    editId: null,
    query: "",
    limit: 100,
    seq: 0,
    lastList: []
  };

  function appName() { return (window.MailStore.catalog && MailStore.catalog.appName) || "Wave Webmail"; }
  function currentList() { return S.lists[S.folderId].rows; }

  function sortList(arr) {
    arr.sort((a, b) => {
      const fa = (a.fileAs || "").toLowerCase(), fb = (b.fileAs || "").toLowerCase();
      if (fa < fb) return -1;
      if (fa > fb) return 1;
      const na = Number(a.id), nb = Number(b.id);
      if (!isNaN(na) && !isNaN(nb) && na !== nb) return na - nb;
      return String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0;
    });
    return arr;
  }

  function makeContact(id, folder, attrs, date, fileAs) {
    attrs = attrs || {};
    const fa = fileAs || "";
    const first = attrs.firstName || "", last = attrs.lastName || "";
    let displayName = "";
    if (first || last) displayName = (first + " " + last).trim();
    else if (attrs.fullName) displayName = attrs.fullName;
    else displayName = "<No Name>";
    return {
      id: String(id), folder: String(folder), attrs: attrs, date: date || Date.now(),
      fileAs: fa,
      listLabel: (first || last || attrs.fullName) ? (displayName || fa) : (fa || displayName),
      displayName: displayName
    };
  }

  const PHONE_TYPES = [
    ["mobilePhone", "Mobile"],
    ["workPhone", "Work"],
    ["homePhone", "Home"],
    ["workFax", "Work Fax"],
    ["homeFax", "Home Fax"],
    ["pager", "Pager"],
    ["otherPhone", "Other"]
  ];
  const PHONE_LABELS = {
    mobilePhone: { label: "Phone:", type: "Mobile" },
    workPhone: { label: "Phone:", type: "Work" },
    homePhone: { label: "Phone:", type: "Home" },
    workFax: { label: "Fax:", type: "Work Fax" },
    homeFax: { label: "Fax:", type: "Home Fax" },
    otherFax: { label: "Fax:", type: "Other Fax" },
    pager: { label: "Pager:", type: "" },
    otherPhone: { label: "Phone:", type: "Other" }
  };
  const SIMPLE_FIELDS = [
    ["company", "Company:"], ["jobTitle", "Job Title:"], ["department", "Department:"],
    ["nickname", "Nickname:"], ["imAddress", "IM:"], ["url", "URL:"],
    ["notes", "Notes:"], ["birthday", "Birthday:"], ["anniversary", "Anniversary:"]
  ];

  function fileAsFor(attrs, mode) {
    const f = (attrs.firstName || "").trim(), l = (attrs.lastName || "").trim(), c = (attrs.company || "").trim();
    const firstLast = (f + " " + l).trim();
    const lastFirst = l && f ? l + ", " + f : (l || f);
    let out = "";
    switch (mode) {
      case "firstLast": out = firstLast || c; break;
      case "company": out = c || lastFirst; break;
      case "lastFirstCompany": out = lastFirst && c ? lastFirst + " (" + c + ")" : (lastFirst || c); break;
      case "firstLastCompany": out = firstLast && c ? firstLast + " (" + c + ")" : (firstLast || c); break;
      case "companyLastFirst": out = c && lastFirst ? c + " (" + lastFirst + ")" : (c || lastFirst); break;
      case "companyFirstLast": out = c && firstLast ? c + " (" + firstLast + ")" : (c || firstLast); break;
      default: out = lastFirst || c;
    }
    return out || attrs.email || attrs.fullName || "";
  }

  /* ---------- data load ---------- */
  function init() {
    wireStatic();
    renderFolders();
    renderToolbar();
    renderBody();
    if (!S.loading) {
      S.loading = MailStore.loadContacts().then((storeData) => {
        S.lists["258"].rows = sortList(storeData.contacts || []);
        S.lists["257"].rows = sortList(storeData.recent || []);
        S.lists["13"].rows = sortList(storeData.emailed || []);
        S.lists["3"].rows = [];
        S.lists["7"].rows = sortList(storeData.contacts || []);
        S.lists["-18"].rows = [];
        S.ready = true;
        if (!S.selectedId) {
          const rows = visibleContacts();
          if (rows.length) S.selectedId = rows[0].id;
        }
        syncSelectionToVisible();
        renderFolders();
        renderToolbar();
        renderBody();
      }).catch((err) => {
        console.error("Contacts load failed", err);
        S.ready = true;
        renderBody();
        UI.toast("Could not load contacts.");
      });
    }
    return S.loading;
  }

  function wireStatic() {
    const nb = $("#new-contact-btn"), caret = $("#new-contact-caret");
    if (nb) nb.addEventListener("click", () => newContact());
    if (caret) caret.addEventListener("click", () => {
      UI.openMenu(caret, [
        { header: "New:" },
        { label: "New Contact", shortcut: "nc", onClick: () => newContact() },
        { label: "New Contact Group", onClick: () => newGroupDialog() }
      ]);
    });
  }

  function title() {
    if (S.mode === "edit" || S.mode === "new") return appName() + ": Contact";
    return appName() + ": Contacts";
  }
  function onShow() {}
  function refresh() {
    if (!S.ready) return;
    renderFolders();
    renderToolbar();
    renderBody();
  }

  /* ---------- sidebar ---------- */
  function renderFolders() {
    const el = $("#contact-folders");
    if (!el) return;
    const treeOrder = ["7", "258", "257", "-18", "13", "3"];
    const childFolders = { "258": true, "257": true };
    el.innerHTML = treeOrder.map((fid) => {
      const f = S.lists[fid];
      if (!f) return "";
      const iconHtml = fid === "3" && I.trashCan ? I.trashCan : (I[f.icon] || I.contacts || "");
      return '<button type="button" class="folder contact-tree__item' + (childFolders[fid] ? " contact-tree__item--child" : "") + '" data-fid="' + esc(fid) + '" aria-current="' + (S.folderId === fid ? "true" : "false") + '">' +
        '<span class="folder__icon">' + iconHtml + "</span>" +
        '<span class="folder__label">' + esc(f.label) + "</span></button>";
    }).join("");
    $$(".folder", el).forEach((b) => b.addEventListener("click", () => selectFolder(b.getAttribute("data-fid"))));
  }
  function selectFolder(fid) {
    if (!S.lists[fid]) return;
    if (S.mode !== "list") return; // stay in the editor while saving/cancelling
    S.folderId = fid;
    S.query = "";
    S.alpha = "All";
    S.limit = 100;
    S.mode = "list";
    const rows = visibleContacts();
    S.selectedId = rows.length ? rows[0].id : null;
    renderFolders();
    renderToolbar();
    renderBody();
  }

  /* ---------- visible / search ---------- */
  function allSearchSource() {
    const out = [];
    ["7", "258", "257", "-18", "13", "3"].forEach((fid) => {
      if (S.lists[fid]) S.lists[fid].rows.forEach((c) => out.push(c));
    });
    return out;
  }
  function filterList(list) {
    const q = S.query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((c) => {
      const hay = [c.displayName, c.listLabel, c.fileAs].concat(Object.keys(c.attrs || {}).map((k) => c.attrs[k])).join(" ").toLowerCase();
      return hay.indexOf(q) !== -1;
    });
  }
  function alphaFilter(list) {
    const a = S.alpha || "All";
    if (a === "All") return list;
    return list.filter((c) => {
      const name = (c.displayName === "<No Name>" ? (c.attrs && c.attrs.email) || (c.attrs && c.attrs.fullName) || c.listLabel : c.displayName) || c.listLabel || "";
      const ch = String(name).trim().charAt(0).toUpperCase();
      if (a === "123") return /[0-9]/.test(ch);
      return ch === a;
    });
  }
  function visibleContacts() {
    const src = S.query.trim() ? allSearchSource() : currentList();
    return alphaFilter(filterList(src));
  }
  function syncSelectionToVisible() {
    const rows = visibleContacts();
    if (S.selectedId && rows.some((c) => c.id === S.selectedId)) return;
    S.selectedId = rows.length ? rows[0].id : null;
  }
  function selectedContact() {
    if (!S.selectedId) return null;
    const rows = visibleContacts();
    return rows.find((c) => c.id === S.selectedId) || null;
  }

  /* ---------- toolbar ---------- */
  function renderToolbar() {
    const el = $("#contacts-toolbar");
    if (!el) return;
    if (window.App && App.isAppActive && App.isAppActive("contacts")) App.setTitle(title());
    if (S.mode === "edit" || S.mode === "new") {
      el.innerHTML =
        '<button type="button" class="tb-btn tb-btn--primary" data-act="save" title="Save contact"><span data-icon="check"></span>Save</button>' +
        '<button type="button" class="tb-btn" data-act="cancel" title="Cancel">Cancel</button>' +
        (S.mode === "edit" ? '<button type="button" class="tb-btn" data-act="editDelete" title="Delete contact"><span data-icon="trash"></span>Delete</button>' : "");
    } else {
      const c = selectedContact();
      const has = !!c;
      el.innerHTML =
        '<button type="button" class="tb-btn" data-act="edit" title="Edit the selected item [e]"><span data-icon="edit"></span>Edit</button>' +
        '<button type="button" class="tb-btn" data-act="delete" title="Move selected item(s) to Trash [Del]"><span data-icon="trash"></span>Delete</button>' +
        '<button type="button" class="tb-btn tb-btn--icon" data-act="move" title="Move selected item(s)" aria-haspopup="true"><span data-icon="move"></span></button>' +
        '<button type="button" class="tb-btn tb-btn--icon" data-act="tag" title="Tag selected item(s)" aria-haspopup="true"><span data-icon="tag"></span></button>' +
        '<button type="button" class="tb-btn tb-btn--icon" data-act="print" title="Print selected item(s)"><span data-icon="print"></span></button>' +
        '<button type="button" class="tb-btn" data-act="actions" title="" aria-haspopup="true">Actions<span class="caret">▾</span></button>';
    }
    el.querySelectorAll("[data-icon]").forEach((sp) => {
      const n = sp.getAttribute("data-icon");
      if (!sp.firstChild && I[n]) sp.innerHTML = I[n];
    });
    el.querySelectorAll("button[data-act]").forEach((b) => {
      b.addEventListener("click", (ev) => {
        if (b.disabled) return;
        ev.stopPropagation();
        toolbarAction(b.getAttribute("data-act"), b);
      });
    });
  }

  function toolbarAction(act, btn) {
    if (act === "edit") return editSelected();
    if (act === "delete") return deleteSelected();
    if (act === "print") return printSelected();
    if (act === "move") return openMoveMenu(btn);
    if (act === "tag") return openTagMenu(btn);
    if (act === "actions") return openActionsMenu(btn);
    if (act === "cancel") return cancelEdit();
    if (act === "save") return saveForm();
    if (act === "editDelete") return deleteEditing();
  }

  function openMoveMenu(btn) {
    const c = selectedContact();
    if (!c) return;
    const items = [{ header: "Move to:" }];
    ["258", "257", "13", "3"].forEach((fid) => {
      if (fid === S.folderId && !S.query) return;
      items.push({ label: S.lists[fid].label, checked: c.folder === fid, onClick: () => moveSelected(fid) });
    });
    UI.openMenu(btn, items);
  }
  function moveSelected(targetFid) {
    const c = selectedContact();
    if (!c) return;
    const list = S.query.trim() ? null : currentList();
    const rows = visibleContacts();
    const idx = rows.indexOf(c);
    if (list) { const i = list.indexOf(c); if (i >= 0) list.splice(i, 1); }
    else {
      ["7", "258", "257", "-18", "13", "3"].forEach((fid) => {
        if (!S.lists[fid]) return;
        const arr = S.lists[fid].rows; const i = arr.indexOf(c); if (i >= 0) arr.splice(i, 1);
      });
    }
    c.folder = targetFid;
    S.lists[targetFid].rows.push(c);
    sortList(S.lists[targetFid].rows);
    // choose next selection in current view
    if (S.query.trim()) {
      syncSelectionToVisible();
    } else {
      const now = visibleContacts();
      S.selectedId = now.length ? now[Math.min(idx, now.length - 1)].id : null;
    }
    renderFolders();
    renderToolbar();
    renderBody();
    UI.toast("Contact moved to " + S.lists[targetFid].label + ".");
  }
  function openTagMenu(btn) {
    const cats = (window.MailStore.catalog && MailStore.catalog.tags) || [];
    const items = [{ header: "Tags" }];
    if (!cats.length) items.push({ label: "No tags", disabled: true });
    cats.forEach((t) => items.push({ label: String(t.name || t), onClick: () => UI.toast("Tagged " + (selectedContact() ? selectedContact().displayName : "contact") + " with " + (t.name || t) + ".") }));
    items.push("-", { label: "New Tag...", onClick: () => newTagDialog() });
    UI.openMenu(btn, items);
  }
  function newTagDialog() {
    UI.dialog({
      title: "New Tag",
      body: '<div class="field"><label for="ctag-name">Tag name:</label><input id="ctag-name" type="text"></div>',
      buttons: [{ label: "Cancel" }, { label: "OK", primary: true, onClick: (w) => {
        const name = (w.querySelector("#ctag-name").value || "").trim();
        if (!name) return false;
        const cat = window.MailStore.catalog;
        if (cat) { cat.tags = cat.tags || []; if (cat.tags.indexOf(name) === -1) cat.tags.push(name); }
        UI.toast('Tag "' + name + '" created.');
      } }]
    });
  }
  function openActionsMenu(btn) {
    const c = selectedContact();
    if (!c) return;
    UI.openMenu(btn, [
      { label: "Find Emails...", onClick: () => findEmails(c) },
      { label: "New Email", shortcut: "nm", onClick: () => { if (window.Compose) Compose.open({ mode: "new" }); } },
      { label: "Forward Contact", onClick: () => forwardContact(c) },
      "-",
      { label: "New Contact", shortcut: "nc", onClick: () => newContact() },
      { label: "New Contact Group", onClick: () => newGroupDialog() }
    ]);
  }
  function forwardContact(c) {
    if (!window.Compose) return;
    const a = c.attrs || {};
    const name = c.displayName || "<No Name>";
    const lines = [];
    const add = (k, v) => { if (v) lines.push(k + ": " + v); };
    add("Name", name);
    add("Email", a.email);
    add("Job Title", a.jobTitle);
    add("Company", a.company);
    PHONE_TYPES.forEach(([k, label]) => add(label, a[k]));
    add("IM", a.imAddress);
    add("Address", [a.street, a.city, a.state, a.zip, a.country].filter(Boolean).join(", "));
    add("URL", a.url);
    add("Notes", a.notes);
    const body = "<div>" + lines.map((x) => esc(x)).join("<br>") + "</div><br>";
    const vcard = ["BEGIN:VCARD", "VERSION:3.0", "FN:" + name, a.firstName || a.lastName ? "N:" + (a.lastName || "") + ";" + (a.firstName || "") + ";;;" : "", a.email ? "EMAIL;TYPE=INTERNET:" + a.email : "", a.company ? "ORG:" + a.company : "", a.jobTitle ? "TITLE:" + a.jobTitle : "", "END:VCARD"].filter(Boolean).join("\r\n");
    let att = null;
    try {
      const blob = new Blob([vcard], { type: "text/vcard" });
      att = { name: name.replace(/[^A-Za-z0-9._ -]+/g, "_").trim() + ".vcf", size: blob.size, ct: "text/vcard", url: URL.createObjectURL(blob), file: "" };
    } catch (e) { att = null; }
    Compose.open({ mode: "new", subject: "Contact: " + name, body: body, attachments: att ? [att] : [] });
  }
  function findEmails(c) {
    const email = (c.attrs && c.attrs.email) || "";
    if (!email) { UI.toast("This contact has no email address."); return; }
    if (window.App) App.showApp("mail");
    const input = $("#search-input");
    if (input) input.value = email;
    if (window.MailApp) MailApp.search(email);
  }
  function printSelected() {
    const c = selectedContact();
    if (!c) return;
    try { window.print(); } catch (e) {}
  }

  /* ---------- list + details rendering ---------- */
  function renderBody() {
    const body = $("#contacts-body");
    if (!body) return;
    if (S.mode === "edit" || S.mode === "new") {
      renderForm(body);
      return;
    }
    const rows = visibleContacts();
    const shown = rows.slice(0, S.limit);
    const listHtml = shown.map((c) => {
      const selected = c.id === S.selectedId;
      const isNoName = c.displayName === "<No Name>";
      const label = isNoName ? ("<No Name> " + ((c.attrs && c.attrs.email) || c.fileAs || "")).trim() : c.listLabel;
      return '<div class="contact-row' + (selected ? " Row-selected Row-focused" : "") + '" role="option" tabindex="0" data-id="' + esc(c.id) + '" aria-selected="' + (selected ? "true" : "false") + '">' +
        '<span class="contact-row__avatar">' + (I.person || "") + "</span>" +
        '<span class="contact-row__name">' + esc(label) + "</span>" +
      "</div>";
    }).join("");
    const countText = !S.ready ? "" : (rows.length > S.limit ? Math.min(S.limit, rows.length) + " of " + rows.length + " contacts" : rows.length + (rows.length === 1 ? " contact" : " contacts"));
    const alpha = ["All", "123"].concat("ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")).map((a) =>
      '<button type="button" class="contact-alpha__item' + ((S.alpha || "All") === a ? " is-active" : "") + '" data-alpha="' + esc(a) + '">' + esc(a) + "</button>").join("");
    const emptyText = S.ready ? "No results found." : "Loading contacts…";
    body.innerHTML =
      '<div class="contacts-list-pane" data-role="list">' +
        '<div class="contacts-count">' + esc(countText) + "</div>" +
        '<div class="contact-alpha" role="toolbar" aria-label="Alphabetical filter">' + alpha + "</div>" +
        (shown.length ? listHtml : '<div class="contacts-empty">' + esc(emptyText) + "</div>") +
        (rows.length > shown.length ? '<div class="contacts-empty c-more">Scroll for more…</div>' : "") +
      "</div>" +
      '<div class="contact-details" data-role="details"></div>';
    const listEl = body.querySelector('[data-role=list]');
    listEl.addEventListener("click", (ev) => {
      const alphaBtn = ev.target.closest("[data-alpha]");
      if (alphaBtn) {
        S.alpha = alphaBtn.getAttribute("data-alpha") || "All";
        S.limit = 100;
        const now = visibleContacts();
        S.selectedId = now.length ? now[0].id : null;
        renderToolbar();
        renderBody();
        return;
      }
      const row = ev.target.closest(".contact-row");
      if (!row) return;
      selectContact(row.getAttribute("data-id"));
    });
    listEl.addEventListener("dblclick", (ev) => {
      const row = ev.target.closest(".contact-row");
      if (!row) return;
      selectContact(row.getAttribute("data-id"));
      editSelected();
    });
    listEl.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        const row = ev.target.closest(".contact-row");
        if (row) { selectContact(row.getAttribute("data-id")); editSelected(); }
      } else if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault();
        const idx = rows.findIndex((c) => c.id === S.selectedId);
        const next = rows[Math.max(0, Math.min(rows.length - 1, idx + (ev.key === "ArrowDown" ? 1 : -1)))];
        if (next) { selectContact(next.id); const nr = listEl.querySelector('.contact-row[data-id="' + CSS.escape(next.id) + '"]'); if (nr) nr.focus(); }
      }
    });
    listEl.addEventListener("scroll", () => {
      if (listEl.scrollTop + listEl.clientHeight >= listEl.scrollHeight - 60) {
        if (S.limit < rows.length) {
          S.limit += 100;
          renderBodyPreserveScroll(listEl.scrollTop);
          renderToolbar();
        }
      }
    });
    renderDetails();
  }
  function renderBodyPreserveScroll(top) {
    renderBody();
    const listEl = $('#contacts-body [data-role=list]');
    if (listEl) listEl.scrollTop = top;
  }
  function selectContact(id) {
    if (S.selectedId === id) return;
    S.selectedId = id;
    $$("#contacts-body .contact-row").forEach((r) => {
      const on = r.getAttribute("data-id") === id;
      r.setAttribute("aria-selected", on ? "true" : "false");
      r.classList.toggle("Row-selected", on);
      r.classList.toggle("Row-focused", on);
    });
    renderToolbar();
    renderDetails();
  }
  function renderDetails() {
    const el = $('#contacts-body [data-role=details]');
    if (!el) return;
    const c = selectedContact();
    if (!c) { el.innerHTML = '<div class="cd-empty">Select a contact to view details.</div>'; return; }
    const a = c.attrs || {};
    const folderLabel = (S.lists[S.folderId] && S.lists[S.folderId].label) || "Contacts";
    const folderIcon = I[(S.lists[S.folderId] && S.lists[S.folderId].icon) || "contacts"] || I.contacts || "";
    let rows = "";
    const row = (label, val, type) => {
      if (val === undefined || val === null || String(val).trim() === "") return;
      rows += "<dt>" + esc(label) + "</dt><dd>" + esc(val) + (type ? '<span class="cd-type">' + esc(type) + "</span>" : "") + "</dd>";
    };
    if (a.email) row("Email:", a.email);
    if (a.email2) row("Email:", a.email2);
    if (a.email3) row("Email:", a.email3);
    ["mobilePhone", "workPhone", "homePhone", "workFax", "homeFax", "otherFax", "pager", "otherPhone"].forEach((k) => {
      if (a[k]) row(PHONE_LABELS[k].label, a[k], PHONE_LABELS[k].type);
    });
    const addrParts = [a.street, a.city, a.state, a.zip, a.country].filter((x) => x && String(x).trim());
    if (addrParts.length) row("Address:", addrParts.join(", "));
    SIMPLE_FIELDS.forEach(([k, label]) => { if (a[k]) row(label, a[k]); });
    el.innerHTML =
      '<div class="cd-head">' +
        '<div class="cd-avatar">' + (I.person || "") + "</div>" +
        "<div>" +
          '<div class="cd-name">Contact</div>' +
          '<div class="cd-folder">' + folderIcon + "<span>" + esc(folderLabel) + "</span></div>" +
        "</div>" +
      "</div>" +
      (rows ? '<dl class="cd-fields">' + rows + "</dl>" : '<div class="cd-empty">No details for this contact.</div>');
  }

  /* ---------- create / edit form ---------- */
  function startEdit(contact) {
    S.mode = contact ? "edit" : "new";
    S.editId = contact ? contact.id : null;
    if (!contact) S.editNewFileAsMode = "lastFirst";
    renderToolbar();
    renderBody();
  }
  function newContact() {
    if (window.App && !App.isAppActive("contacts")) App.showApp("contacts");
    if (!S.ready) {
      init().then(() => startEdit(null));
    } else startEdit(null);
  }
  function editSelected() {
    const c = selectedContact();
    if (!c) { UI.toast("Select a contact first."); return; }
    startEdit(c);
  }
  function cancelEdit() {
    S.mode = "list"; S.editId = null;
    renderToolbar();
    renderBody();
  }
  function editingContact() {
    if (S.mode !== "edit" || !S.editId) return null;
    for (const fid of Object.keys(S.lists)) {
      const hit = S.lists[fid].rows.find((c) => c.id === S.editId);
      if (hit) return hit;
    }
    return null;
  }
  function deleteEditing() {
    const c = editingContact();
    if (!c) { cancelEdit(); return; }
    removeContact(c);
    S.mode = "list"; S.editId = null;
    renderToolbar();
    renderBody();
  }
  function removeContact(c) {
    const rows = visibleContacts();
    const idx = rows.indexOf(c);
    const arr = S.lists[c.folder] ? S.lists[c.folder].rows : currentList();
    const i = arr.indexOf(c);
    if (S.folderId === "3" && !S.query.trim()) {
      if (i >= 0) arr.splice(i, 1);
    } else {
      if (S.query.trim()) {
        ["7", "258", "257", "-18", "13", "3"].forEach((fid) => { if (!S.lists[fid]) return; const a = S.lists[fid].rows; const k = a.indexOf(c); if (k >= 0) a.splice(k, 1); });
      } else if (i >= 0) arr.splice(i, 1);
      c.folder = "3";
      S.lists["3"].rows.push(c);
      sortList(S.lists["3"].rows);
    }
    if (S.query.trim()) syncSelectionToVisible();
    else {
      const now = visibleContacts();
      S.selectedId = now.length ? now[Math.min(idx, now.length - 1)].id : null;
    }
    renderFolders();
    UI.toast("Contact deleted.");
  }
  function deleteSelected() {
    const c = selectedContact();
    if (!c) return;
    removeContact(c);
    renderToolbar();
    renderBody();
  }

  function fieldVal(a, k) { return a && a[k] != null ? String(a[k]) : ""; }

  function renderForm(body) {
    const existing = editingContact();
    const a = existing ? (existing.attrs || {}) : {};
    // phone: pick the stored phone field
    let phoneKey = "mobilePhone";
    for (const [k] of PHONE_TYPES) if (a[k]) { phoneKey = k; break; }
    // date
    let otherVal = "", otherType = "birthday";
    if (a.birthday) { otherVal = a.birthday; otherType = "birthday"; }
    else if (a.anniversary) { otherVal = a.anniversary; otherType = "anniversary"; }
    const faMode = existing ? guessFileAsMode(existing, a) : "lastFirst";

    body.innerHTML =
      '<div class="cedit" data-role="edit">' +
        '<div class="cedit__head">' +
          '<div class="cedit__avatar">' + (I.person || "") + "</div>" +
          '<div class="cedit__title">' + (existing ? "Edit Contact" : "New Contact") + "</div>" +
        "</div>" +
        '<form class="cedit-grid" data-role="cform" autocomplete="off">' +
          '<label for="cf-fileas">File as:</label>' +
          '<div class="row"><select id="cf-fileas" data-field="__fileasMode">' +
            [["lastFirst", "Last, First"], ["firstLast", "First Last"], ["company", "Company"],
             ["lastFirstCompany", "Last, First (Company)"], ["firstLastCompany", "First Last (Company)"],
             ["companyLastFirst", "Company (Last, First)"], ["companyFirstLast", "Company (First Last)"]]
              .map(([v, t]) => '<option value="' + v + '"' + (v === faMode ? " selected" : "") + ">" + esc(t) + "</option>").join("") +
          "</select></div>" +

          '<div class="cedit-section">Name</div>' +
          '<label for="cf-first">First:</label><div class="row"><input id="cf-first" type="text" data-field="firstName" placeholder="First" value="' + esc(fieldVal(a, "firstName")) + '"></div>' +
          '<label for="cf-last">Last:</label><div class="row"><input id="cf-last" type="text" data-field="lastName" placeholder="Last" value="' + esc(fieldVal(a, "lastName")) + '"></div>' +
          '<label for="cf-title">Job Title:</label><div class="row"><input id="cf-title" type="text" data-field="jobTitle" placeholder="Job Title" value="' + esc(fieldVal(a, "jobTitle")) + '"></div>' +
          '<label for="cf-company">Company:</label><div class="row"><input id="cf-company" type="text" data-field="company" placeholder="Company" value="' + esc(fieldVal(a, "company")) + '"></div>' +

          '<div class="cedit-section">Email</div>' +
          '<label for="cf-email">Email:</label><div class="row"><input id="cf-email" type="text" data-field="email" placeholder="Email Address" value="' + esc(fieldVal(a, "email")) + '"></div>' +

          '<div class="cedit-section">Phone</div>' +
          '<label for="cf-phone">Phone:</label><div class="row">' +
            '<select data-field="__phoneType" class="type" title="Phone type">' +
              PHONE_TYPES.map(([k, t]) => '<option value="' + k + '"' + (k === phoneKey ? " selected" : "") + ">" + esc(t) + "</option>").join("") +
            "</select>" +
            '<input id="cf-phone" type="text" data-field="__phoneValue" placeholder="Phone Number" value="' + esc(a[phoneKey] || "") + '">' +
          "</div>" +

          '<div class="cedit-section">IM</div>' +
          '<label for="cf-im">IM:</label><div class="row"><input id="cf-im" type="text" data-field="imAddress" placeholder="IM" value="' + esc(fieldVal(a, "imAddress")) + '"></div>' +

          '<div class="cedit-section">Address</div>' +
          '<label for="cf-street">Address:</label><div class="row"><textarea id="cf-street" data-field="street" placeholder="Street">' + esc(fieldVal(a, "street")) + "</textarea></div>" +
          '<label for="cf-city">City:</label><div class="row"><input id="cf-city" type="text" data-field="city" placeholder="City" value="' + esc(fieldVal(a, "city")) + '"></div>' +
          '<label for="cf-state">State:</label><div class="row"><input id="cf-state" type="text" data-field="state" placeholder="State/Province" value="' + esc(fieldVal(a, "state")) + '"></div>' +
          '<label for="cf-zip">Zip:</label><div class="row"><input id="cf-zip" type="text" data-field="zip" placeholder="Postal Code" value="' + esc(fieldVal(a, "zip")) + '"></div>' +
          '<label for="cf-country">Country:</label><div class="row"><input id="cf-country" type="text" data-field="country" placeholder="Country/Region" value="' + esc(fieldVal(a, "country")) + '"></div>' +

          '<div class="cedit-section">URL</div>' +
          '<label for="cf-url">URL:</label><div class="row"><input id="cf-url" type="text" data-field="url" placeholder="URL" value="' + esc(fieldVal(a, "url")) + '"></div>' +

          '<div class="cedit-section">Other</div>' +
          '<label for="cf-other">Date:</label><div class="row">' +
            '<select data-field="__otherType" class="type"><option value="birthday"' + (otherType === "birthday" ? " selected" : "") + ">Birthday</option><option value=\"anniversary\"" + (otherType === "anniversary" ? " selected" : "") + ">Anniversary</option></select>" +
            '<input id="cf-other" type="text" data-field="__otherValue" placeholder="Date" value="' + esc(otherVal) + '">' +
          "</div>" +
          '<label for="cf-notes">Notes:</label><div class="row"><textarea id="cf-notes" data-field="notes" placeholder="Notes">' + esc(fieldVal(a, "notes")) + "</textarea></div>" +
        "</form>" +
      "</div>";
    const first = body.querySelector("#cf-first");
    if (first) first.focus();
  }

  function guessFileAsMode(contact, attrs) {
    const f = contact.fileAs || "";
    for (const m of ["lastFirst", "firstLast", "company", "lastFirstCompany", "firstLastCompany", "companyLastFirst", "companyFirstLast"]) {
      if (fileAsFor(attrs, m).toLowerCase() === f.toLowerCase()) return m;
    }
    return "lastFirst";
  }

  function saveForm() {
    const body = $("#contacts-body");
    const form = body && body.querySelector('[data-role=cform]');
    if (!form) return;
    const val = (sel) => { const el = form.querySelector(sel); return el ? String(el.value || "").trim() : ""; };
    const existing = editingContact();
    const attrs = existing ? Object.assign({}, existing.attrs) : {};
    const setOrDel = (k, v) => { if (v) attrs[k] = v; else delete attrs[k]; };
    setOrDel("firstName", val('[data-field=firstName]'));
    setOrDel("lastName", val('[data-field=lastName]'));
    setOrDel("jobTitle", val('[data-field=jobTitle]'));
    setOrDel("company", val('[data-field=company]'));
    setOrDel("email", val('[data-field=email]'));
    const phoneType = val('[data-field=__phoneType]') || "mobilePhone";
    const phoneVal = val('[data-field=__phoneValue]');
    PHONE_TYPES.forEach(([k]) => { delete attrs[k]; });
    if (phoneVal) attrs[phoneType] = phoneVal;
    setOrDel("imAddress", val('[data-field=imAddress]'));
    setOrDel("street", val('[data-field=street]'));
    setOrDel("city", val('[data-field=city]'));
    setOrDel("state", val('[data-field=state]'));
    setOrDel("zip", val('[data-field=zip]'));
    setOrDel("country", val('[data-field=country]'));
    setOrDel("url", val('[data-field=url]'));
    const otherType = val('[data-field=__otherType]') || "birthday";
    const otherVal = val('[data-field=__otherValue]');
    delete attrs.birthday; delete attrs.anniversary;
    if (otherVal) attrs[otherType] = otherVal;
    setOrDel("notes", val('[data-field=notes]'));

    const faMode = val('[data-field=__fileasMode]') || "lastFirst";
    const anyValue = Object.keys(attrs).some((k) => String(attrs[k] || "").trim() !== "");
    if (!anyValue) { UI.toast("Enter a name or email address."); return; }

    // Recompute derived display pieces after edits
    delete attrs.fullName;
    if ((attrs.firstName || attrs.lastName) && !existing) {
      // displayName derives from first/last
    }
    const fileAs = fileAsFor(attrs, faMode);

    if (existing) {
      existing.attrs = attrs;
      existing.fileAs = fileAs;
      existing.date = existing.date || Date.now();
      const first = attrs.firstName || "", last = attrs.lastName || "";
      let dn = "";
      if (first || last) dn = (first + " " + last).trim();
      else if (attrs.fullName) dn = attrs.fullName;
      else if (fileAs) dn = fileAs;
      else if (attrs.email) dn = attrs.email;
      else dn = "<No Name>";
      existing.displayName = dn;
      existing.listLabel = fileAs || dn;
      sortList(S.lists[existing.folder].rows);
      S.folderId = existing.folder;
      S.query = "";
      S.selectedId = existing.id;
    } else {
      const id = "n" + Date.now().toString(36) + "-" + (++S.seq);
      const c = makeContact(id, "258", attrs, Date.now(), fileAs);
      S.lists["258"].rows.push(c);
      sortList(S.lists["258"].rows);
      S.folderId = "258";
      S.query = "";
      S.selectedId = c.id;
    }
    S.mode = "list"; S.editId = null;
    S.limit = Math.max(S.limit, 100);
    renderFolders();
    renderToolbar();
    renderBody();
    UI.toast("Contact saved.");
  }

  /* ---------- contact group ---------- */
  function newGroupDialog() {
    UI.dialog({
      title: "New Contact Group",
      body:
        '<div class="field"><label for="cg-name">Group Name:</label><input id="cg-name" type="text"></div>' +
        '<div class="field"><label for="cg-members">Members (email addresses, comma separated):</label><textarea id="cg-members" rows="4"></textarea></div>',
      buttons: [
        { label: "Cancel" },
        { label: "Save", primary: true, onClick: (w) => {
          const name = (w.querySelector("#cg-name").value || "").trim();
          const members = (w.querySelector("#cg-members").value || "").split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);
          if (!name) { UI.toast("Enter a group name."); return false; }
          if (!members.length) { UI.toast("Enter at least one member."); return false; }
          const attrs = { firstName: name, email: members[0], notes: "Group members: " + members.join(", ") };
          const id = "n" + Date.now().toString(36) + "-" + (++S.seq);
          const fileAs = name;
          const c = makeContact(id, "258", attrs, Date.now(), fileAs);
          S.lists["258"].rows.push(c);
          sortList(S.lists["258"].rows);
          if (!S.ready) { S.ready = true; }
          if (window.App && App.isAppActive("contacts")) {
            S.folderId = "258"; S.query = ""; S.mode = "list";
            S.selectedId = c.id;
            renderFolders(); renderToolbar(); renderBody();
          }
          UI.toast("Contact group saved.");
        } }
      ]
    });
  }

  /* ---------- search ---------- */
  function search(q) {
    if (window.App && !App.isAppActive("contacts")) App.showApp("contacts");
    const run = () => {
      S.query = String(q || "").trim();
      S.alpha = "All";
      S.mode = "list";
      S.limit = 100;
      S.selectedId = null;
      const rows = visibleContacts();
      if (rows.length) S.selectedId = rows[0].id;
      renderToolbar();
      renderBody();
      document.title = title();
    };
    if (!S.ready) { init().then(run); } else run();
  }

  return {
    init: init,
    title: title,
    onShow: onShow,
    refresh: refresh,
    search: search,
    newContact: newContact,
    newGroupDialog: newGroupDialog,
    editSelected: editSelected,
    deleteSelected: deleteSelected,
    selectFolder: selectFolder,
    state: S
  };
})();

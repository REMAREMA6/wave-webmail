/* Wave Mail application: folder list, message list (toolbar, columns, sorting, menus,
 * reading pane), message view (header, remote-image bar, attachments, body),
 * search results, and the session-only mailbox mutations. */
window.MailApp = (function () {
  "use strict";
  const $ = UI.$, $$ = UI.$$, esc = UI.esc;
  const I = window.ICONS;
  const CAT = window.MailStore.catalog;
  const NOW = (CAT.snapshot && CAT.snapshot.now) || Date.now();

  const ALL_COLS = ["fg", "pr", "tg", "rd", "st", "fr", "at", "su", "fo", "sz", "dt"];
  const COL_WIDTH = { fg: "21px", pr: "14px", tg: "21px", rd: "21px", st: "21px", fr: "108px", at: "21px", su: "minmax(120px,1fr)", fo: "50px", sz: "48px", dt: "78px" };
  const COL_LABELS = [["fg", "Flag"], ["pr", "Priority"], ["tg", "Tag"], ["rd", "All/Unread"], ["st", "Status"], ["fr", "From"], ["at", "Attachment"], ["su", "Subject"], ["fo", "Folder"], ["sz", "Size"], ["dt", "Received"]];
  const SENT_LIKE = { "5": 1, "6": 1 };
  const MOVE_FOLDERS = ["2", "5", "4", "3", "148038", "147614", "259"];

  const S = {
    folderId: "2",
    allRows: [],
    rows: [],
    selected: new Set(),
    lastSelId: null,
    limit: 100,
    sortAsc: false,
    readingPane: "off",
    groupByConv: false,
    cols: { fg: true, pr: true, tg: true, rd: true, st: true, fr: true, at: true, su: true, fo: true, sz: true, dt: true },
    extraBodies: new Map(),
    msgTab: null,
    searchTab: null,
    paneToken: 0,
    initialized: false
  };

  /* ---------- small helpers ---------- */
  function fCount(f) {
    // Wave's sidebar/title count is the unread count; Drafts keeps its total in the list meta only.
    return f.unread > 0 ? f.unread : 0;
  }
  function folderTitle(f) {
    const c = f ? fCount(f) : 0;
    return CAT.appName + ": " + (f ? f.label : "Mail") + (c > 0 ? " (" + c + ")" : "");
  }
  function icon(name, cls) {
    return '<span' + (cls ? ' class="' + cls + '"' : "") + ">" + (I[name] || "") + "</span>";
  }
  function listFolderRows(fid) {
    // all mail folders except Drafts? sidebar keeps Drafts; mail move menu excludes it
    return MailStore.folders;
  }
  function updateFolderUI() {
    renderSidebar();
    updateTitle();
  }
  function updateTitle() {
    if (window.App && App.isAppActive && App.isAppActive("mail")) {
      const f = MailStore.folderById(S.folderId);
      App.setTitle(folderTitle(f));
    }
  }

  /* ---------- sidebar ---------- */
  function renderSidebar() {
    const list = $("#folder-list");
    if (!list) return;
    list.innerHTML = MailStore.folders.map((f) => {
      const c = fCount(f);
      const ic = I[f.icon] || I.folder;
      return '<button type="button" class="folder" data-fid="' + esc(f.id) + '" aria-current="' + (String(S.folderId) === String(f.id) ? "true" : "false") + '">' +
        '<span class="folder__icon">' + ic + '</span>' +
        '<span class="folder__label">' + esc(f.label) + '</span>' +
        (c > 0 ? '<span class="folder__count"> (' + c + ')</span>' : "") + "</button>";
    }).join("");
    renderTags();
  }
  function renderTags() {
    const el = $("#tag-list");
    if (!el) return;
    const tags = CAT.tags || [];
    el.innerHTML = tags.map((t) => '<button type="button" class="folder" data-tag="' + esc(t) + '">' +
      '<span class="folder__icon">' + (I.tag || "") + '</span><span class="folder__label">' + esc(t) + "</span></button>").join("");
  }
  function renderSearches() {
    const el = $("#search-list");
    if (!el) return;
    const items = CAT.searches || [];
    el.innerHTML = items.map((s) => '<button type="button" class="folder" data-search-item>' +
      '<span class="folder__icon">' + (I.search || "") + '</span><span class="folder__label">' + esc(s.name || s) + "</span></button>").join("");
  }

  /* ---------- column layout ---------- */
  function applyColsTo(root) {
    const keys = ALL_COLS.filter((k) => S.cols[k]);
    root.style.setProperty("--mail-cols", keys.length ? keys.map((k) => COL_WIDTH[k]).join(" ") : "minmax(0,1fr)");
    root.querySelectorAll("[data-col]").forEach((c) => {
      const k = c.getAttribute("data-col");
      if (k in S.cols) c.hidden = !S.cols[k];
    });
  }

  /* ---------- list rendering ---------- */
  function fromCell(r) {
    if (SENT_LIKE[String(r.folderId)]) return "";
    return r.fromLabel || "";
  }
  function statusIconName(r) {
    const f = r.flags || "";
    if (f.indexOf("d") !== -1) return "draft";
    if (f.indexOf("s") !== -1) return "sent";
    if (r.replied) return "reply";
    if (r.forwarded) return "forward";
    return r.unread ? "mail" : "mailOpen";
  }
  function rowHtml(r, idx) {
    const unread = !!r.unread;
    const subject = r.subject || "<No Subject>";
    const frag = (r.fragment || "").trim();
    const folder = MailStore.folderById(r.folderId);
    return '<div class="msg-row Row ' + ((idx || 0) % 2 === 0 ? "RowEven" : "RowOdd") + (unread ? " unread" : "") + '" data-id="' + esc(r.id) + '" role="row" aria-selected="' + (S.selected.has(r.id) ? "true" : "false") + '">' +
      '<div class="c-ico c-ico--flag" data-col="fg">' + (r.flagged ? icon("flag") : "") + "</div>" +
      '<div class="c-ico c-ico--prio" data-col="pr">' + (r.high ? '<span class="prio prio--high">!</span>' : r.low ? '<span class="prio prio--low">↓</span>' : "") + "</div>" +
      '<div class="c-ico c-ico--tag" data-col="tg"></div>' +
      '<div class="c-ico c-ico--read" data-col="rd">' + (unread ? '<span class="dot"></span>' : "") + "</div>" +
      '<div class="c-ico c-ico--status" data-col="st"><span class="env">' + (I[statusIconName(r)] || "") + "</span></div>" +
      '<div class="c-from" data-col="fr">' + esc(fromCell(r)) + "</div>" +
      '<div class="c-ico c-ico--att" data-col="at">' + (r.attachment ? icon("paperclip") : "") + "</div>" +
      '<div class="c-subject" data-col="su"><span class="s">' + esc(subject) + "</span>" + (frag ? ' <span class="snip">- ' + esc(frag) + "</span>" : "") + "</div>" +
      '<div class="c-folder" data-col="fo">' + esc(folder ? folder.label : "") + "</div>" +
      '<div class="c-size" data-col="sz">' + (r.size ? esc(UI.formatSize(r.size)) : "") + "</div>" +
      '<div class="c-date" data-col="dt">' + esc(UI.formatListDate(r.date, NOW)) + "</div>" +
      "</div>";
  }
  function sortRows(arr) {
    return arr.slice().sort((a, b) => (S.sortAsc ? a.date - b.date : b.date - a.date));
  }
  function renderMailRows(preserveScroll) {
    const listEl = $("#msg-list");
    if (!listEl) return;
    const keep = listEl.scrollTop;
    const slice = S.rows.slice(0, S.limit);
    listEl.innerHTML = slice.map((r, i) => rowHtml(r, i)).join("");
    const emptyEl = $("#mail-empty");
    if (emptyEl) emptyEl.hidden = slice.length > 0;
    applyColsTo($("#view-mail"));
    applyRowClasses(listEl);
    if (preserveScroll) listEl.scrollTop = keep;
  }
  function updateMeta() {
    const el = document.querySelector("#mail-toolbar [data-role=meta]");
    if (!el) return;
    const total = S.rows.length;
    if (!total) { el.textContent = ""; return; }
    if (S.limit < total) {
      // Wave's Trash view shows the capped pagination hint "100+ messages".
      el.textContent = String(S.folderId) === "3" ? "100+ messages" : S.limit + " of " + total + " messages";
    } else el.textContent = total === 1 ? "1 message" : total + " messages";
  }
  function applyRowClasses(listEl) {
    if (!listEl) return;
    const rows = Array.from(listEl.querySelectorAll(".msg-row"));
    let focused = rows.find((el) => S.selected.has(el.getAttribute("data-id"))) || rows[0] || null;
    rows.forEach((el) => {
      const id = el.getAttribute("data-id");
      const on = S.selected.has(id);
      el.classList.toggle("Row-selected", on);
      el.classList.toggle("Row-focused", el === focused);
      el.setAttribute("aria-selected", on ? "true" : "false");
    });
  }
  function pruneSelection() {
    const ids = new Set(S.rows.map((r) => r.id));
    for (const id of Array.from(S.selected)) if (!ids.has(id)) S.selected.delete(id);
  }
  function updateSelectionUi() {
    const btns = $$("#mail-toolbar [data-action]");
    const n = S.selected.size;
    const setDis = (a, d) => btns.forEach((b) => { if (b.getAttribute("data-action") === a) b.disabled = d; });
    setDis("edit", n !== 1);
    setDis("reply", n !== 1);
    setDis("replyAll", n !== 1);
    setDis("forward", n !== 1);
    ["delete", "spam", "move", "tag", "actions"].forEach((a) => setDis(a, n === 0));
    $$("#msg-list .msg-row").forEach((el) => el.setAttribute("aria-selected", S.selected.has(el.getAttribute("data-id")) ? "true" : "false"));
    if (S.readingPane !== "off") renderReadingPane();
  }
  function refreshListDomOnly() {
    S.rows = sortRows(S.allRows);
    pruneSelection();
    renderMailRows(true);
    updateSelectionUi();
    updateMeta();
    renderSidebar();
    updateTitle();
  }
  async function refreshCurrentFolder() {
    let rows;
    try { rows = await MailStore.loadList(S.folderId); } catch (e) { rows = []; }
    S.allRows = rows;
    S.rows = sortRows(rows);
    S.limit = 100;
    pruneSelection();
    const tb = $("#mail-toolbar");
    if (tb) {
      const html = toolbarHtml();
      if (tb.dataset.folder !== String(S.folderId)) {
        tb.innerHTML = html;
        tb.dataset.folder = String(S.folderId);
      }
    }
    const hdr = $("#mail-list-header");
    if (hdr) hdr.innerHTML = listHeaderHtml();
    const scroller = $("#msg-list");
    renderMailRows(false);
    if (scroller) scroller.scrollTop = 0;
    updateSelectionUi();
    updateMeta();
    renderSidebar();
    updateTitle();
  }
  async function selectFolder(fid) {
    fid = String(fid);
    S.folderId = fid;
    S.selected.clear();
    S.lastSelId = null;
    S.limit = 100;
    if (window.App && !App.isAppActive("mail")) App.showApp("mail");
    await refreshCurrentFolder();
  }
  function findRow(id) {
    id = String(id);
    return S.allRows.find((r) => r.id === id) || null;
  }
  function selectedRows() {
    return Array.from(S.selected).map((id) => findRow(id)).filter(Boolean);
  }

  /* ---------- toolbar ---------- */
  function toolbarHtml() {
    const fid = String(S.folderId);
    const isDrafts = fid === "6";
    const isJunk = fid === "4";
    const isTrash = fid === "3";
    const deleteTitle = (isJunk || isTrash) ? "Delete selected item(s) permanently [Del]" : "Move selected item(s) to Trash [Del]";
    const spamTitle = isJunk ? "Mark selected item(s) as not Spam [ms]" : "Mark selected item(s) as Spam [ms]";
    return '' +
      (isDrafts ? '<button class="tb-btn" data-action="edit" title="Edit the selected item" disabled>' + icon("edit") + 'Edit</button>' : '') +
      '<button class="tb-btn" data-action="reply" title="Reply to the sender of the selected message [r]" disabled>' + icon("reply") + 'Reply</button>' +
      '<button class="tb-btn" data-action="replyAll" title="Reply to all recipients of the selected message [a]" disabled>' + icon("replyAll") + 'Reply to All</button>' +
      '<button class="tb-btn" data-action="forward" title="Forward the selected message [f]" disabled>' + icon("forward") + 'Forward</button>' +
      '<span class="tb-sep"></span>' +
      '<button class="tb-btn" data-action="delete" title="' + deleteTitle + '" disabled>' + icon("trash") + 'Delete</button>' +
      (isDrafts ? '' : '<button class="tb-btn" data-action="spam" title="' + spamTitle + '" disabled>' + icon("junk") + (isJunk ? 'Not Spam' : 'Spam') + '</button>') +
      '<span class="tb-sep"></span>' +
      '<button class="tb-btn tb-btn--icon" data-action="move" title="Move selected item(s)" aria-haspopup="true" disabled>' + icon("move") + '<span class="caret">▾</span></button>' +
      '<button class="tb-btn tb-btn--icon" data-action="tag" title="Tag selected item(s)" aria-haspopup="true" disabled>' + icon("tag") + '<span class="caret">▾</span></button>' +
      '<span class="tb-sep"></span>' +
      '<button class="tb-btn" data-action="actions" title="" aria-haspopup="true" disabled>Actions<span class="caret">▾</span></button>' +
      '<span class="tb-spacer"></span>' +
      '<span class="toolbar__meta" data-role="meta"></span>' +
      '<button class="tb-btn tb-btn--plain" data-action="readMore" title="Scroll current message if possible, or go to next unread message [Space]" disabled>Read More</button>' +
      '<button class="tb-btn tb-btn--plain" data-action="view" title="Change view options" aria-haspopup="true">View' + icon("chevronDown") + '</button>';
  }
  function listHeaderHtml(fid) {
    fid = String(fid == null ? S.folderId : fid);
    const sentLike = !!SENT_LIKE[fid];
    const fromLabel = sentLike ? "To" : "From";
    const dateLabel = fid === "6" ? "Last Saved" : (fid === "5" ? "Sent" : "Received");
    return '' +
      '<div class="c-ico c-ico--flag" data-col="fg" title="Flag">' + icon("flag") + '</div>' +
      '<div class="c-ico" data-col="pr" title="Priority"></div>' +
      '<div class="c-ico" data-col="tg" title="Tag">' + icon("tag") + '</div>' +
      '<div class="c-ico" data-col="rd" title="All/Unread">' + icon("circle") + '</div>' +
      '<div class="c-ico" data-col="st" title="Status">' + icon("mail") + '</div>' +
      '<div class="c-from" data-col="fr">' + fromLabel + '</div>' +
      '<div class="c-ico" data-col="at" title="Attachment">' + icon("paperclip") + '</div>' +
      '<div class="c-subject" data-col="su">Subject</div>' +
      '<div class="c-folder" data-col="fo">Folder</div>' +
      '<div class="c-size" data-col="sz">Size</div>' +
      '<div class="c-date" data-col="dt">' + dateLabel + '</div>';
  }
  function bindToolbar(toolbar, ctl) {
    const btns = () => $$("[data-action]", toolbar);
    ctl.updateButtons = function () {
      const sel = ctl.getSelectedRows();
      const n = sel.length;
      const setDis = (a, d) => btns().forEach((b) => { if (b.getAttribute("data-action") === a) b.disabled = d; });
      setDis("edit", n !== 1);
      setDis("reply", n !== 1);
      setDis("replyAll", n !== 1);
      setDis("forward", n !== 1);
      ["delete", "spam", "move", "tag", "actions"].forEach((a) => setDis(a, n === 0));
      setDis("readMore", true);
      setDis("view", false);
    };
    toolbar.addEventListener("click", async (ev) => {
      const btn = ev.target.closest("[data-action]");
      if (!btn || btn.disabled) return;
      const act = btn.getAttribute("data-action");
      const sel = ctl.getSelectedRows();
      if (act === "edit" && sel.length === 1) {
        const row = sel[0];
        if ((row.flags || "").indexOf("d") !== -1) openDraft(row);
        else openEditAsNew(row);
      } else if (act === "reply" || act === "replyAll" || act === "forward") {
        if (sel.length === 1) await openComposeFor(act, sel[0]);
      } else if (act === "delete") {
        await deleteRows(sel);
        ctl.afterChange();
      } else if (act === "spam") {
        await moveRows(sel, "4");
        ctl.afterChange();
      } else if (act === "move") {
        openMoveMenu(btn, sel, ctl);
      } else if (act === "tag") {
        openTagMenu(btn, sel, ctl);
      } else if (act === "actions") {
        openActionsMenu(btn, sel, ctl);
      } else if (act === "readMore") {
        if (ctl.readMore) ctl.readMore();
      } else if (act === "view") {
        openViewMenu(btn, ctl);
      }
    });
    ctl.updateButtons();
  }
  function updateMailToolbar() {
    const tb = $("#mail-toolbar");
    if (!tb) return;
    const n = S.selected.size;
    const setDis = (a, d) => { const b = tb.querySelector('[data-action="' + a + '"]'); if (b) b.disabled = d; };
    setDis("edit", n !== 1);
    setDis("reply", n !== 1);
    setDis("replyAll", n !== 1);
    setDis("forward", n !== 1);
    ["delete", "spam", "move", "tag", "actions"].forEach((a) => setDis(a, n === 0));
    setDis("readMore", true);
    setDis("view", false);
  }

  /* ---------- message mutations ---------- */
  function folderIsDrafts(f) { return String(f.id) === "6"; }
  async function setRowsUnread(rows, unread) {
    for (const row of rows) {
      if (!!row.unread === !!unread) continue;
      row.unread = !!unread;
      let flags = row.flags || "";
      if (unread) { if (flags.indexOf("u") === -1) flags += "u"; }
      else flags = flags.replace(/u/g, "");
      row.flags = flags;
      const f = MailStore.folderById(row.folderId);
      if (f && !folderIsDrafts(f)) f.count = Math.max(0, fCount(f) + (unread ? 1 : -1));
    }
    if (S.msgTab) {
      // keep list state behind the open message in sync
    }
    const f = MailStore.folderById(S.folderId);
    if (f) S.rows = sortRows(S.allRows);
    refreshListDomOnly();
  }
  async function setRowsFlagged(rows, flagged) {
    for (const row of rows) {
      row.flagged = !!flagged;
      let flags = row.flags || "";
      if (flagged) { if (flags.indexOf("f") === -1) flags += "f"; }
      else flags = flags.replace(/f/g, "");
      row.flags = flags;
    }
    refreshListDomOnly();
  }
  async function moveRow(row, targetFid) {
    targetFid = String(targetFid);
    const srcFid = String(row.folderId);
    if (srcFid === targetFid) return;
    const srcF = MailStore.folderById(srcFid), dstF = MailStore.folderById(targetFid);
    let srcRows = [];
    try { srcRows = await MailStore.loadList(srcFid); } catch (e) { srcRows = []; }
    const i = srcRows.indexOf(row);
    if (i >= 0) srcRows.splice(i, 1);
    if (!row._bodyFid) row._bodyFid = srcFid;
    row.folderId = targetFid;
    let dstRows = [];
    try { dstRows = await MailStore.loadList(targetFid); } catch (e) { dstRows = []; }
    dstRows.unshift(row);
    if (srcF) {
      srcF.total = Math.max(0, (srcF.total || 0) - 1);
      if (folderIsDrafts(srcF)) srcF.count = srcF.total;
      else if (row.unread) srcF.count = Math.max(0, fCount(srcF) - 1);
    }
    if (dstF) {
      dstF.total = (dstF.total || 0) + 1;
      if (folderIsDrafts(dstF)) dstF.count = dstF.total;
      else if (row.unread) dstF.count = fCount(dstF) + 1;
    }
  }
  async function moveRows(rows, targetFid) {
    for (const row of rows) await moveRow(row, targetFid);
  }
  async function removeRow(row) {
    const fid = String(row.folderId);
    let rows = [];
    try { rows = await MailStore.loadList(fid); } catch (e) { rows = []; }
    const i = rows.indexOf(row);
    if (i >= 0) rows.splice(i, 1);
    const f = MailStore.folderById(fid);
    if (f) {
      f.total = Math.max(0, (f.total || 0) - 1);
      if (folderIsDrafts(f)) f.count = f.total;
      else if (row.unread) f.count = Math.max(0, fCount(f) - 1);
    }
  }
  async function deleteRows(rows) {
    for (const row of rows) {
      if (String(row.folderId) === "3") await removeRow(row); // in Trash: delete for good (session)
      else await moveRow(row, "3");
    }
    for (const row of rows) S.selected.delete(row.id);
  }
  async function addMessage(fid, row, entry) {
    fid = String(fid);
    row.folderId = fid;
    if (entry) S.extraBodies.set(String(row.id), entry);
    let rows = [];
    try { rows = await MailStore.loadList(fid); } catch (e) { rows = []; }
    rows.unshift(row);
    const f = MailStore.folderById(fid);
    if (f) {
      f.total = (f.total || 0) + 1;
      if (folderIsDrafts(f)) f.count = f.total;
      else if (row.unread) f.count = fCount(f) + 1;
    }
    refreshListDomOnly();
  }
  async function getBodyEntry(row) {
    const extra = S.extraBodies.get(String(row.id));
    if (extra) return extra;
    const bfid = row._bodyFid || row.folderId;
    return await MailStore.getBody(bfid, row.id);
  }

  /* ---------- compose hooks ---------- */
  async function openComposeFor(mode, row) {
    let entry = null;
    try { entry = await getBodyEntry(row); } catch (e) { entry = null; }
    if (!window.Compose) { UI.toast("Compose is not loaded."); return; }
    openMsgCompose(mode, row, entry);
  }
  function openMsgCompose(mode, row, entry) {
    Compose.open({ mode: mode, row: row, entry: entry });
  }
  function openDraft(row) {
    if (!window.Compose) return;
    Compose.open({ mode: "draft", row: row });
  }
  function openEditAsNew(row) {
    if (!window.Compose) return;
    if ((row.flags || "").indexOf("d") !== -1) { openDraft(row); return; }
    openComposeFor("editNew", row);
  }

  /* ---------- contacts lookup (header bubbles) ---------- */
  let contactMapPromise = null;
  function getContactsMap() {
    if (!contactMapPromise) {
      contactMapPromise = MailStore.loadContacts().then((data) => {
        const map = new Map();
        (data.contacts || []).forEach((c) => {
          const em = (c.attrs.email || "").toLowerCase();
          if (em && !map.has(em)) map.set(em, c.displayName || c.fileAs || em);
        });
        return map;
      }).catch(() => new Map());
    }
    return contactMapPromise;
  }
  function bubbleName(o, cmap) {
    const em = (o.email || "").toLowerCase();
    if (em && cmap && cmap.has(em)) return cmap.get(em);
    return o.email || o.name || o.personal || "";
  }
  function bubbles(list, cmap) {
    return list.map((o) => '<span class="addr" title="' + esc(o.email) + '">' + esc(bubbleName(o, cmap)) + "</span>").join(" ");
  }
  function parseRecipients(entry, row) {
    const src = entry && entry.e && entry.e.length ? entry.e : null;
    const list = src ? src.map((a) => ({ email: a[0] || "", name: a[1] || "", personal: a[2] || "", type: a[3] || "" }))
      : (row.e || []).map((r) => ({ email: r[0] || "", name: r[1] || "", personal: r[2] || "", type: r[3] || "" }));
    const out = { from: [], to: [], cc: [], bcc: [], replyTo: [] };
    list.forEach((o) => {
      if (o.type === "f") out.from.push(o);
      else if (o.type === "t") out.to.push(o);
      else if (o.type === "c") out.cc.push(o);
      else if (o.type === "b") out.bcc.push(o);
      else if (o.type === "r") out.replyTo.push(o);
    });
    if (!out.from.length && list.length && !src) out.from.push(list[0]);
    return out;
  }

  /* ---------- body parts / html preparation ---------- */
  function classifyParts(entry) {
    const inline = [], atts = [];
    (entry.parts || []).forEach((p) => {
      const cd = (p.cd || "").toLowerCase();
      if (cd === "attachment") atts.push(p);
      else if (cd === "inline" || p.ci) inline.push(p);
      else if ((p.fn || "").trim()) atts.push(p);
    });
    return { inline: inline, atts: atts };
  }
  function prepareHtml(raw) {
    if (!raw) return null;
    const fullDoc = new DOMParser().parseFromString(raw, "text/html");
    const blockedDoc = new DOMParser().parseFromString(raw, "text/html");
    let remote = false, count = 0;
    const marks = [];
    blockedDoc.querySelectorAll("img[src], input[type=image][src], source[src]").forEach((el) => {
      const src = el.getAttribute("src") || "";
      if (/^(https?:)?\/\//i.test(src)) { remote = true; count++; marks.push(src); el.setAttribute("data-blocked-src", src); el.removeAttribute("src"); }
    });
    // Zimbra leaves deferred remote images as dfsrc="…" (tracking pixels etc.)
    blockedDoc.querySelectorAll("[dfsrc]").forEach((el) => {
      const src = el.getAttribute("dfsrc") || "";
      if (/^(https?:)?\/\//i.test(src)) {
        remote = true; count++; marks.push(src);
        el.setAttribute("data-blocked-src", src);
        el.removeAttribute("dfsrc");
      }
    });
    fullDoc.querySelectorAll("[dfsrc]").forEach((el) => {
      const src = el.getAttribute("dfsrc") || "";
      if (/^(https?:)?\/\//i.test(src)) { el.setAttribute("src", src); el.removeAttribute("dfsrc"); }
    });
    blockedDoc.querySelectorAll("[background]").forEach((el) => {
      const bg = el.getAttribute("background") || "";
      if (/^(https?:)?\/\//i.test(bg)) { remote = true; count++; el.setAttribute("data-blocked-bg", bg); el.removeAttribute("background"); }
    });
    const scrubCss = (css) => {
      let hit = false;
      const out = String(css || "")
        .replace(/@import[^;]+;/gi, () => { hit = true; return ""; })
        .replace(/url\(\s*(['"]?)((?:https?:)?\/\/[^)]*?)\1\s*\)/gi, () => { hit = true; return "none"; });
      if (hit) { remote = true; count++; }
      return out;
    };
    blockedDoc.querySelectorAll("style").forEach((st) => { st.textContent = scrubCss(st.textContent); });
    blockedDoc.querySelectorAll("[style]").forEach((el) => {
      const s = el.getAttribute("style") || "";
      if (/url\s*\(/i.test(s)) el.setAttribute("style", scrubCss(s));
    });
    return { fullDoc: fullDoc, blockedDoc: blockedDoc, remote: remote, remoteCount: count };
  }
  function serializeDoc(doc, baseHref) {
    const headInner = doc.head ? doc.head.innerHTML : "";
    const body = doc.body;
    const bodyAttrs = body ? Array.from(body.attributes).map((a) => ' ' + a.name + '="' + esc(a.value) + '"').join("") : "";
    const bodyInner = body ? body.innerHTML : "";
    const baseStyle = '<style id="clone-msg-style">html{overflow-x:hidden}body{margin:8px 6px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.45;color:#000;word-wrap:break-word}img{max-width:100%;height:auto}</style>';
    return '<!doctype html><html><head><meta charset="utf-8"><base href="' + esc(baseHref) + '" target="_blank">' + headInner + baseStyle + "</head><body" + bodyAttrs + ">" + bodyInner + "</body></html>";
  }
  function fitFrame(iframe) {
    try {
      const d = iframe.contentDocument;
      if (!d) return;
      const h = Math.max(
        d.documentElement ? d.documentElement.scrollHeight : 0,
        d.body ? d.body.scrollHeight : 0,
        d.body ? d.body.offsetHeight : 0
      );
      iframe.style.height = Math.max(40, Math.ceil(h) + 16) + "px";
    } catch (e) {
      iframe.style.height = "600px";
    }
  }
  function wireFrame(iframe) {
    iframe.addEventListener("load", () => {
      fitFrame(iframe);
      try {
        const w = iframe.contentWindow, d = iframe.contentDocument;
        if (w && w.ResizeObserver && d && d.body) {
          try { new w.ResizeObserver(() => fitFrame(iframe)).observe(d.body); } catch (e2) {}
        }
        if (d) d.querySelectorAll("img").forEach((im) => {
          im.addEventListener("load", () => fitFrame(iframe));
          im.addEventListener("error", () => fitFrame(iframe));
        });
      } catch (e) {}
      setTimeout(() => fitFrame(iframe), 250);
      setTimeout(() => fitFrame(iframe), 900);
      setTimeout(() => fitFrame(iframe), 2200);
    });
  }

  /* ---------- message body rendering (full view and reading pane) ---------- */
  async function renderMessageInto(container, row, entry, opts) {
    opts = opts || {};
    let cmap = new Map();
    try { cmap = await getContactsMap(); } catch (e) {}
    const rec = parseRecipients(entry, row);
    const parts = (entry && entry.parts) || [];
    const cls = classifyParts(entry || {});
    const subject = row.subject || "<No Subject>";
    const base = new URL(".", location.href).href;

    const metaRows = [];
    const addMeta = (label, list) => {
      if (!list || !list.length) return;
      metaRows.push("<dt>" + esc(label) + ":</dt><dd>" + bubbles(list, cmap) + "</dd>");
    };
    addMeta("From", rec.from);
    addMeta("To", rec.to);
    addMeta("Cc", rec.cc);
    addMeta("Bcc", rec.bcc);
    addMeta("Reply To", rec.replyTo);

    let bodyHtml = "";
    let isPlain = ((entry && entry.ct) || "").toLowerCase().indexOf("text/plain") === 0;
    let prep = null;
    let rawBody = "";
    if (entry) {
      if (isPlain) {
        bodyHtml = '<div class="msg-plain">' + esc(entry.html || "") + "</div>";
      } else {
        rawBody = MailStore.rewriteCids(entry.html || "", row.id, parts);
        if (rawBody) {
          prep = prepareHtml(rawBody);
          bodyHtml = '<iframe class="msg-frame" frameborder="0" scrolling="no" title="Message with subject: ' + esc(subject) + '" data-role="frame"></iframe>';
        }
      }
    }
    if (!bodyHtml) bodyHtml = '<div class="msg-note">This message has no displayable body in this capture.</div>';

    let attHtml = "";
    if (cls.atts.length) {
      attHtml = '<div class="msg-atts" data-role="atts">' + cls.atts.map((p) => {
        const name = p.fn || p.filename || ("Attachment " + p.part);
        const href = p.url || (p.file ? MailStore.attUrl(row.id, p) : "");
        const inner = icon("file") + '<span class="att__name">' + esc(name) + "</span>" +
          (p.s != null ? ' <span class="att__size">(' + esc(UI.formatSize(p.s)) + ")</span>" : "");
        if (href) return '<a class="att" href="' + esc(href) + '" download="' + esc(name) + '" title="Download ' + esc(name) + '">' + inner + "</a>";
        return '<span class="att" title="Attachment file is not in this capture">' + inner + "</span>";
      }).join("") + "</div>";
    }

    const fromEmail = (rec.from[0] && rec.from[0].email) || row.fromEmail || "";
    const domain = fromEmail.indexOf("@") !== -1 ? fromEmail.split("@")[1] : "";
    let infoHtml = "";
    if (prep && prep.remote) {
      infoHtml = '<div class="msg-info" data-role="infobar">' +
        '<span class="msg-info__icon">' + (I.warning || "") + "</span>" +
        '<div class="msg-info__text">' +
          '<div><span>External images are not displayed.</span>&nbsp; <a href="javascript:void(0)" data-role="display-images">Display Images</a></div>' +
          (domain ? '<div><span>Always display images sent from</span>&nbsp; <a href="javascript:void(0)" data-role="always-domain">' + esc(domain) + "</a> or " +
            '<a href="javascript:void(0)" data-role="always-email">' + esc(fromEmail) + "</a></div>" : "") +
        "</div>" +
        '<button type="button" class="msg-info__close" data-role="close-info" aria-label="Close">×</button>' +
        "</div>";
    }

    container.innerHTML =
      '<div class="msg-header">' +
        '<div class="msg-avatar">' + (I.person || "") + "</div>" +
        '<div class="msg-headmain">' +
          '<div class="msg-toprow"><h1 class="msg-subject">' + esc(subject) + '</h1><span class="msg-date">' + esc(UI.formatFullDate(row.date)) + "</span></div>" +
          '<dl class="msg-meta">' + metaRows.join("") + "</dl>" +
        "</div>" +
      "</div>" +
      infoHtml +
      attHtml +
      '<div class="msg-body-wrap">' + bodyHtml + "</div>";

    const iframe = container.querySelector('[data-role=frame]');
    if (iframe) {
      wireFrame(iframe);
      iframe.srcdoc = serializeDoc(prep.blockedDoc, base);
    }
    const bar = container.querySelector('[data-role=infobar]');
    if (bar) {
      const showImages = () => {
        if (iframe) iframe.srcdoc = serializeDoc(prep.fullDoc, base);
        bar.remove();
        UI.toast("External images are now displayed.");
      };
      const a1 = bar.querySelector('[data-role=display-images]');
      const a2 = bar.querySelector('[data-role=always-domain]');
      const a3 = bar.querySelector('[data-role=always-email]');
      const close = bar.querySelector('[data-role=close-info]');
      if (a1) a1.addEventListener("click", showImages);
      if (a2) a2.addEventListener("click", () => { showImages(); UI.toast("Images from " + domain + " will now be displayed."); });
      if (a3) a3.addEventListener("click", () => { showImages(); UI.toast("Images from " + fromEmail + " will now be displayed."); });
      if (close) close.addEventListener("click", () => bar.remove());
    }
  }

  /* ---------- reading pane ---------- */
  function renderReadingPane() {
    const pane = $("#reading-pane"), ws = $("#mail-workspace");
    if (!pane || !ws) return;
    const mode = S.readingPane;
    ws.classList.toggle("mail-workspace--bottom", mode === "bottom");
    if (mode === "off") { pane.hidden = true; pane.innerHTML = ""; return; }
    pane.hidden = false;
    const token = ++S.paneToken;
    const sel = selectedRows();
    if (sel.length !== 1) { pane.innerHTML = ""; return; }
    const row = sel[0];
    pane.innerHTML = '<div class="msg-note">Loading message…</div>';
    (async () => {
      try {
        const entry = await getBodyEntry(row);
        if (token !== S.paneToken) return;
        const wrap = document.createElement("div");
        wrap.className = "msg-window";
        pane.innerHTML = "";
        pane.appendChild(wrap);
        await renderMessageInto(wrap, row, entry, { compact: true });
      } catch (e) {
        if (token !== S.paneToken) return;
        pane.innerHTML = '<div class="msg-note">Message content is not available in this capture.</div>';
      }
    })();
  }
  function setReadingPane(mode) {
    S.readingPane = mode;
    renderReadingPane();
    if (mode !== "off") {
      const sel = selectedRows();
      if (sel.length === 1 && sel[0].unread) {
        setRowsUnread([sel[0]], false).then(() => { /* refreshListDomOnly re-renders pane */ });
      }
    }
  }

  /* ---------- message view tab ---------- */
  function messageToolbarHtml() {
    return '' +
      '<button class="tb-btn" data-ma="close" title="Close">' + icon("close") + 'Close</button>' +
      '<span class="tb-sep"></span>' +
      '<button class="tb-btn" data-ma="reply" title="Reply">' + icon("reply") + 'Reply</button>' +
      '<button class="tb-btn" data-ma="replyAll" title="Reply to All">' + icon("replyAll") + 'Reply to All</button>' +
      '<button class="tb-btn" data-ma="forward" title="Forward">' + icon("forward") + 'Forward</button>' +
      '<span class="tb-sep"></span>' +
      '<button class="tb-btn" data-ma="delete" title="Delete">' + icon("trash") + 'Delete</button>' +
      '<button class="tb-btn" data-ma="spam" title="Spam">' + icon("junk") + 'Spam</button>' +
      '<span class="tb-sep"></span>' +
      '<button class="tb-btn tb-btn--icon" data-ma="move" title="Move" aria-haspopup="true">' + icon("move") + '<span class="caret">▾</span></button>' +
      '<button class="tb-btn tb-btn--icon" data-ma="tag" title="Tag" aria-haspopup="true">' + icon("tag") + '<span class="caret">▾</span></button>' +
      '<span class="tb-sep"></span>' +
      '<button class="tb-btn" data-ma="actions" title="Actions" aria-haspopup="true">Actions<span class="caret">▾</span></button>';
  }
  async function buildMsgTab(el, row, tab) {
    el.classList.add("msgview");
    el.innerHTML = '<div class="toolbar" role="toolbar">' + messageToolbarHtml() + '</div>' +
      '<div class="msgview__scroll"><div class="msg-window" data-role="win"><div class="msg-note">Loading message…</div></div></div>';
    const closeTab = () => { if (S.msgTab) App.closeDynamic(S.msgTab, { force: true }); };
    const ctl = {
      afterChange: () => { refreshListDomOnly(); },
      getSelectedRows: () => [row]
    };
    el.querySelector(".toolbar").addEventListener("click", async (ev) => {
      const btn = ev.target.closest("[data-ma]");
      if (!btn) return;
      const act = btn.getAttribute("data-ma");
      if (act === "close") closeTab();
      else if (act === "reply" || act === "replyAll" || act === "forward") await openComposeFor(act, row);
      else if (act === "delete") { await deleteRows([row]); closeTab(); }
      else if (act === "spam") { await moveRows([row], "4"); closeTab(); }
      else if (act === "move") {
        const c2 = { afterChange: () => closeTab(), getSelectedRows: () => [row], mapMode: true };
        openMoveMenu(btn, [row], c2);
      } else if (act === "tag") openTagMenu(btn, [row], ctl);
      else if (act === "actions") openActionsMenu(btn, [row], ctl);
    });
    const win = el.querySelector("[data-role=win]");
    try {
      const entry = await getBodyEntry(row);
      await renderMessageInto(win, row, entry, {});
    } catch (e) {
      win.innerHTML = '<div class="msg-note">Message content is not available in this capture.</div>';
    }
  }
  async function openMessage(row) {
    if (!row) return;
    const isDraft = (row.flags || "").indexOf("d") !== -1;
    if (isDraft) { openDraft(row); return; }
    if (row.unread) await setRowsUnread([row], false);
    if (S.msgTab) { App.closeDynamic(S.msgTab, { force: true }); S.msgTab = null; }
    const label = (row.subject || "<No Subject>").slice(0, 15);
    const title = CAT.appName + ": " + (row.subject || "<No Subject>");
    let tabRef = null;
    tabRef = App.openDynamic({
      type: "msg", label: label, title: title,
      onClose: () => { if (S.msgTab === tabRef) S.msgTab = null; if (window.App && App.isAppActive && App.isAppActive("mail")) { updateMeta(); renderMailRows(true); } },
      build: (view) => { buildMsgTab(view, row, tabRef); }
    });
    S.msgTab = tabRef;
    return tabRef;
  }
  async function openMessageById(fid, id) {
    let rows = [];
    try { rows = await MailStore.loadList(fid); } catch (e) { rows = []; }
    const row = rows.find((r) => r.id === String(id));
    if (row) await openMessage(row);
    else UI.toast("Message not found.");
  }

  /* ---------- menus ---------- */
  function openMoveMenu(anchor, rows, ctl) {
    const items = [{ header: "Mail Folders" }];
    MOVE_FOLDERS.forEach((fid) => {
      const f = MailStore.folderById(fid);
      if (!f) return;
      items.push({ label: f.label, onClick: async () => {
        await moveRows(rows, fid);
        updateFolderUI();
        if (ctl && ctl.afterChange) ctl.afterChange();
        if (ctl && !ctl.mapMode && S.selected.size) S.selected.clear();
        if (!ctl || !ctl.mapMode) { refreshListDomOnly(); }
      } });
    });
    items.push("-");
    items.push({ label: "New Folder", onClick: newFolderDialog });
    UI.openMenu(anchor, items);
  }
  function openTagMenu(anchor, rows, ctl) {
    UI.openMenu(anchor, [
      { label: "New Tag", shortcut: "nt", onClick: newTagDialog },
      { label: "Remove Tag", disabled: true }
    ]);
  }
  function openActionsMenu(anchor, rows, ctl) {
    const hasUnread = rows.some((r) => r.unread);
    const hasRead = rows.some((r) => !r.unread);
    const anyFlagged = rows.some((r) => r.flagged);
    const one = rows.length === 1 ? rows[0] : null;
    const items = [
      { label: "Print", shortcut: "p", onClick: () => { try { window.print(); } catch (e) {} } },
      { label: "Mark as Read", shortcut: "mr", disabled: !hasUnread, onClick: async () => { await setRowsUnread(rows, false); if (ctl && ctl.afterChange) ctl.afterChange(); } },
      { label: "Mark as Unread", shortcut: "mu", disabled: !hasRead, onClick: async () => { await setRowsUnread(rows, true); if (ctl && ctl.afterChange) ctl.afterChange(); } },
      { label: "Flag", shortcut: "mf", disabled: !rows.some((r) => !r.flagged), onClick: async () => { await setRowsFlagged(rows, true); if (ctl && ctl.afterChange) ctl.afterChange(); } },
      { label: "Unflag", shortcut: "mf", disabled: !anyFlagged, onClick: async () => { await setRowsFlagged(rows, false); if (ctl && ctl.afterChange) ctl.afterChange(); } },
      "-",
      { label: "Redirect", onClick: () => redirectDialog(rows) },
      { label: "Edit as New", disabled: !one, onClick: () => { if (one) openEditAsNew(one); } },
      { label: "Create Filter", onClick: () => { if (one) createFilterDialog(one); } },
      { label: "Create Appointment", onClick: () => { if (window.App) App.showApp("calendar"); if (window.CalendarApp) CalendarApp.newAppointment(); } },
      { label: "Create Task", onClick: () => { if (window.App) App.showApp("tasks"); if (window.TasksApp) TasksApp.newTask(); } },
      { label: "Open in a separate window", disabled: !one, onClick: () => { if (one) openSeparateWindow(one); } },
      { label: "Show Original", disabled: !one, onClick: () => { if (one) showOriginal(one); } },
      { label: "Show Conversation", disabled: !one, onClick: () => { if (one) showConversation(one); } }
    ];
    UI.openMenu(anchor, items);
  }
  function openViewMenu(anchor, ctl) {
    const items = [
      { label: "By Conversation", shortcut: "vc", checked: S.groupByConv, onClick: () => { S.groupByConv = true; } },
      { label: "By Message", shortcut: "vm", checked: !S.groupByConv, onClick: () => { S.groupByConv = false; } },
      "-",
      { label: "Reading Pane", submenu: [
        { label: "At The Bottom", checked: S.readingPane === "bottom", onClick: () => setReadingPane("bottom") },
        { label: "On The Right", checked: S.readingPane === "right", onClick: () => setReadingPane("right") },
        { label: "Off", checked: S.readingPane === "off", onClick: () => setReadingPane("off") }
      ] },
      { label: "Sort by", submenu: [
        { label: "Ascending", checked: S.sortAsc, onClick: () => { S.sortAsc = true; if (ctl && ctl.resort) ctl.resort(); } },
        { label: "Descending", checked: !S.sortAsc, onClick: () => { S.sortAsc = false; if (ctl && ctl.resort) ctl.resort(); } }
      ] },
      { label: "Group By", submenu: [{ label: "None", checked: true }] },
      { label: "Display", submenu: COL_LABELS.map(([k, label]) => ({
        label: label, checked: !!S.cols[k],
        onClick: () => { S.cols[k] = !S.cols[k]; if (ctl && ctl.reapplyColumns) ctl.reapplyColumns(); }
      })) }
    ];
    UI.openMenu(anchor, items);
  }

  /* ---------- dialogs ---------- */
  function openSeparateWindow(row) {
    const url = location.href.split("#")[0] + "#msg=" + encodeURIComponent(row.folderId + ":" + row.id);
    try { window.open(url, "_blank", "width=1200,height=800"); } catch (e) {}
  }
  function redirectDialog(rows) {
    UI.dialog({
      title: "Redirect", body: '<div class="field"><label for="redir-to">To:</label><input id="redir-to" type="text" placeholder=" name@example.com"></div><p class="pref-note">Redirect sends the selected message to another address without changing the original sender.</p>',
      buttons: [{ label: "Cancel" }, { label: "OK", primary: true, onClick: (w) => {
        const v = (w.querySelector("#redir-to").value || "").trim();
        if (!v) { UI.toast("Please enter an address."); return false; }
        UI.toast("Message redirected to " + v + " (session only).");
      } }]
    });
  }
  function createFilterDialog(row) {
    const from = row.fromEmail || "";
    const opts = MailStore.folders.map((f) => '<option value="' + esc(f.id) + '">' + esc(f.label) + "</option>").join("");
    UI.dialog({
      title: "Create Filter",
      body: '<div class="field"><label for="cf-name">Filter Name:</label><input id="cf-name" type="text" value="' + esc(from ? "From " + from : "New filter") + '"></div>' +
        '<div class="field"><label for="cf-from">From contains:</label><input id="cf-from" type="text" value="' + esc(from) + '"></div>' +
        '<div class="field"><label for="cf-folder">Move to folder:</label><select id="cf-folder">' + opts + "</select></div>",
      buttons: [{ label: "Cancel" }, { label: "OK", primary: true, onClick: (w) => {
        const name = w.querySelector("#cf-name").value.trim() || "Filter";
        const fromVal = w.querySelector("#cf-from").value.trim();
        const folderId = w.querySelector("#cf-folder").value;
        if (!Array.isArray(MailStore.prefs.filterRules)) MailStore.prefs.filterRules = [];
        MailStore.prefs.filterRules.push({ name: name, from: fromVal, folderId: folderId, active: true });
        UI.toast("Filter created.");
      } }]
    });
  }
  async function showOriginal(row) {
    let entry = null;
    try { entry = await getBodyEntry(row); } catch (e) {}
    const rec = parseRecipients(entry, row);
    const lines = [];
    lines.push("From: " + (row.fromLabel ? row.fromLabel + " <" + row.fromEmail + ">" : row.fromEmail));
    lines.push("To: " + (rec.to.map((o) => o.email).join(", ") || ""));
    if (rec.cc.length) lines.push("Cc: " + rec.cc.map((o) => o.email).join(", "));
    lines.push("Date: " + UI.formatFullDate(row.date));
    lines.push("Subject: " + (row.subject || ""));
    lines.push("");
    lines.push(entry ? ((entry.ct === "text/plain" ? "" : "Content-Type: text/html; charset=utf-8\n\n") + (entry.html || "")) : "(body not available)");
    UI.dialog({ title: "Show Original", body: "<pre>" + esc(lines.join("\n")) + "</pre>", buttons: [{ label: "Close", primary: true }] });
  }
  function normalizeSubject(s) {
    let x = String(s || "").trim();
    let prev;
    do { prev = x; x = x.replace(/^(re|fwd?|fw|aw|sv)\s*:\s*/i, "").trim(); } while (x !== prev);
    return x.toLowerCase();
  }
  async function showConversation(row) {
    const base = normalizeSubject(row.subject);
    const matches = [];
    for (const f of MailStore.folders) {
      let rows = [];
      try { rows = await MailStore.loadList(f.id); } catch (e) { continue; }
      rows.forEach((r) => {
        if (r.id === row.id) { matches.push(r); return; }
        if (base && normalizeSubject(r.subject) === base) matches.push(r);
      });
    }
    matches.sort((a, b) => b.date - a.date);
    openSearchResults({
      rows: matches,
      label: (row.subject || "<No Subject>").slice(0, 15),
      title: CAT.appName + ": " + (row.subject || "<No Subject>"),
      metaMode: "count"
    });
  }
  function newTagDialog() {
    UI.dialog({
      title: "New Tag", body: '<div class="field"><label for="nt-name">Tag name:</label><input id="nt-name" type="text" value=""></div>',
      buttons: [{ label: "Cancel" }, { label: "OK", primary: true, onClick: (w) => {
        const name = (w.querySelector("#nt-name").value || "").trim();
        if (!name) { UI.toast("Please enter a tag name."); return false; }
        if (!Array.isArray(CAT.tags)) CAT.tags = [];
        if (CAT.tags.indexOf(name) === -1) CAT.tags.push(name);
        renderTags();
        UI.toast("Tag created.");
      } }]
    });
  }
  let ufolderSeq = 0;
  function newFolderDialog() {
    const opts = MailStore.folders.map((f) => '<option value="' + esc(f.id) + '">' + esc(f.label) + "</option>").join("");
    UI.dialog({
      title: "New Folder",
      body: '<div class="field"><label for="nf-name">Folder name:</label><input id="nf-name" type="text" value=""></div>' +
        '<div class="field"><label for="nf-parent">Parent folder:</label><select id="nf-parent"><option value="">—</option>' + opts + "</select></div>",
      buttons: [{ label: "Cancel" }, { label: "OK", primary: true, onClick: (w) => {
        const name = (w.querySelector("#nf-name").value || "").trim();
        if (!name) { UI.toast("Please enter a folder name."); return false; }
        const id = "u" + (++ufolderSeq);
        MailStore.folders.push({ id: id, name: name, label: name, icon: "folder", total: 0, unread: 0, count: 0, size: 0 });
        renderSidebar();
        UI.toast("Folder created.");
      } }]
    });
  }

  /* ---------- search results / conversation list view ---------- */
  function openSearchResults(opts) {
    if (S.searchTab) { App.closeDynamic(S.searchTab, { force: true }); S.searchTab = null; }
    const st = { rows: opts.rows || [], selected: new Set(), lastSelId: null, limit: 100 };
    const metaMode = opts.metaMode || "search";
    let tabRef = null;
    tabRef = App.openDynamic({
      type: "search",
      label: opts.label || "Search",
      title: opts.title || (CAT.appName + ": Search results"),
      onClose: () => { if (S.searchTab === tabRef) S.searchTab = null; refreshListDomOnly(); },
      build: (el) => buildSearchView(el, st, metaMode, tabRef)
    });
    S.searchTab = tabRef;
    return tabRef;
  }
  function buildSearchView(el, st, metaMode, tab) {
    el.classList.add("searchview");
    el.innerHTML = '<div class="toolbar" role="toolbar">' + toolbarHtml() + "</div>" +
      '<div class="mail-body"><div class="list-pane">' +
      '<div class="list-header" data-role="header" role="row">' + listHeaderHtml() + "</div>" +
      '<div class="list-scroll" data-role="list" role="rowgroup"></div>' +
      '<div class="list-empty" data-role="empty" hidden>No results found.</div>' +
      "</div></div>";
    const listEl = el.querySelector("[data-role=list]");
    const emptyEl = el.querySelector("[data-role=empty]");
    const metaEl = el.querySelector("[data-role=meta]");
    const toolbar = el.querySelector(".toolbar");

    function metaText() {
      const total = st.rows.length;
      if (metaMode === "search") {
        if (!total) return "0 messages";
        if (total > 100) return "100+ messages";
        return total === 1 ? "1 message" : total + " messages";
      }
      if (!total) return "";
      if (total === 1) return "1 message";
      return total + " messages";
    }
    function render() {
      const slice = st.rows.slice(0, st.limit);
      listEl.innerHTML = slice.map((r, ri) => {
        const unread = !!r.unread;
        const subject = r.subject || "<No Subject>";
        const frag = (r.fragment || "").trim();
        const folder = MailStore.folderById(r.folderId);
        return '<div class="msg-row Row ' + (ri % 2 === 0 ? "RowEven" : "RowOdd") + (unread ? " unread" : "") + '" data-id="' + esc(r.id) + '" role="row" aria-selected="' + (st.selected.has(r.id) ? "true" : "false") + '">' +
          '<div class="c-ico c-ico--flag" data-col="fg">' + (r.flagged ? icon("flag") : "") + "</div>" +
          '<div class="c-ico c-ico--prio" data-col="pr">' + (r.high ? '<span class="prio prio--high">!</span>' : r.low ? '<span class="prio prio--low">↓</span>' : "") + "</div>" +
          '<div class="c-ico c-ico--tag" data-col="tg"></div>' +
          '<div class="c-ico c-ico--read" data-col="rd">' + (unread ? '<span class="dot"></span>' : "") + "</div>" +
          '<div class="c-ico c-ico--status" data-col="st"><span class="env">' + (I[statusIconName(r)] || "") + "</span></div>" +
          '<div class="c-from" data-col="fr">' + esc(fromCell(r)) + "</div>" +
          '<div class="c-ico c-ico--att" data-col="at">' + (r.attachment ? icon("paperclip") : "") + "</div>" +
          '<div class="c-subject" data-col="su"><span class="s">' + esc(subject) + "</span>" + (frag ? ' <span class="snip">- ' + esc(frag) + "</span>" : "") + "</div>" +
          '<div class="c-folder" data-col="fo">' + esc(folder ? folder.label : "") + "</div>" +
          '<div class="c-size" data-col="sz">' + (r.size ? esc(UI.formatSize(r.size)) : "") + "</div>" +
          '<div class="c-date" data-col="dt">' + esc(UI.formatListDate(r.date, NOW)) + "</div>" +
          "</div>";
      }).join("");
      emptyEl.hidden = slice.length > 0;
      applyColsTo(el);
      if (metaEl) metaEl.textContent = metaText();
    }
    function syncSel() {
      listEl.querySelectorAll(".msg-row").forEach((r) => r.setAttribute("aria-selected", st.selected.has(r.getAttribute("data-id")) ? "true" : "false"));
      ctl.updateButtons();
    }
    const ctl = {
      getSelectedRows: () => st.rows.filter((r) => st.selected.has(r.id)),
      afterChange: () => { st.rows = st.rows.filter((r) => MailStore.folderById(r.folderId)); render(); listEl.querySelectorAll(".msg-row").forEach((r) => { if (!st.rows.some((x) => x.id === r.getAttribute("data-id"))) st.selected.delete(r.getAttribute("data-id")); }); syncSel(); if (window.App && App.isAppActive && App.isAppActive("mail")) refreshListDomOnly(); },
      reapplyColumns: () => { render(); },
      resort: () => { st.rows = sortRows(st.rows); render(); },
      readMore: () => { const by = Math.max(100, Math.floor(listEl.clientHeight * 0.8)); listEl.scrollTop += by; }
    };
    bindToolbar(toolbar, ctl);
    listEl.addEventListener("click", (ev) => {
      const rowEl = ev.target.closest(".msg-row");
      if (!rowEl) return;
      const id = rowEl.getAttribute("data-id");
      if (ev.shiftKey && st.lastSelId) {
        const ids = Array.from(listEl.querySelectorAll(".msg-row")).map((e) => e.getAttribute("data-id"));
        const a = ids.indexOf(st.lastSelId), b = ids.indexOf(id);
        if (a >= 0 && b >= 0) {
          const [lo, hi] = a < b ? [a, b] : [b, a];
          for (let i = lo; i <= hi; i++) st.selected.add(ids[i]);
        }
      } else if (ev.ctrlKey || ev.metaKey) {
        if (st.selected.has(id)) st.selected.delete(id); else st.selected.add(id);
        st.lastSelId = id;
      } else {
        st.selected.clear(); st.selected.add(id); st.lastSelId = id;
      }
      syncSel();
    });
    listEl.addEventListener("dblclick", (ev) => {
      const rowEl = ev.target.closest(".msg-row");
      if (!rowEl) return;
      const row = st.rows.find((r) => r.id === rowEl.getAttribute("data-id"));
      if (row) openMessage(row);
    });
    listEl.addEventListener("scroll", () => {
      if (listEl.scrollTop + listEl.clientHeight >= listEl.scrollHeight - 60 && st.limit < st.rows.length) {
        st.limit += 100;
        render();
      }
    });
    render();
    ctl.updateButtons();
  }
  async function search(query) {
    const q = String(query || "").trim().toLowerCase();
    if (!q) return null;
    const results = [];
    for (const f of MailStore.folders) {
      let rows = [];
      try { rows = await MailStore.loadList(f.id); } catch (e) { continue; }
      for (const r of rows) {
        const hay = ((r.subject || "") + " " + (r.fragment || "") + " " + (r.fromLabel || "") + " " + (r.fromEmail || "")).toLowerCase();
        if (hay.indexOf(q) !== -1) results.push(r);
      }
    }
    results.sort((a, b) => b.date - a.date);
    return openSearchResults({ rows: results, label: "Search", title: CAT.appName + ": Search results", metaMode: "search" });
  }

  /* ---------- init ---------- */
  function init() {
    if (S.initialized) return;
    S.initialized = true;
    MailStore.folders.forEach((f) => { f.count = fCount(f); });
    renderSearches();
    renderSidebar();
    // replace the static toolbar with the live one
    const tb = $("#mail-toolbar");
    if (tb) { tb.innerHTML = toolbarHtml(); tb.dataset.folder = String(S.folderId); }

    // folder clicks
    $("#folder-list").addEventListener("click", (ev) => {
      const b = ev.target.closest(".folder");
      if (b && b.getAttribute("data-fid")) selectFolder(b.getAttribute("data-fid"));
    });
    const tagList = $("#tag-list");
    if (tagList) tagList.addEventListener("click", (ev) => {
      const b = ev.target.closest("[data-tag]");
      if (b) UI.toast("No messages tagged " + b.getAttribute("data-tag") + ".");
    });

    // new message + new menu
    const nm = $("#new-message");
    if (nm) nm.addEventListener("click", () => { if (window.Compose) Compose.open({ mode: "new" }); });
    const nb = $("#new-menu-btn");
    if (nb) nb.addEventListener("click", () => {
      UI.openMenu(nb, [
        { label: "Message", shortcut: "nm", onClick: () => { if (window.Compose) Compose.open({ mode: "new" }); } },
        { label: "Contact", shortcut: "nc", onClick: () => { if (window.ContactsApp) ContactsApp.newContact(); } },
        { label: "Contact Group", onClick: () => { if (window.ContactsApp) ContactsApp.newGroupDialog(); } },
        { label: "Appointment", shortcut: "na", onClick: () => { if (window.App) App.showApp("calendar"); if (window.CalendarApp) CalendarApp.newAppointment(); } },
        { label: "Task", shortcut: "nk", onClick: () => { if (window.App) App.showApp("tasks"); if (window.TasksApp) TasksApp.newTask(); } },
        { label: "Folder", shortcut: "nf", onClick: newFolderDialog },
        { label: "Tag", shortcut: "nt", onClick: newTagDialog },
        { label: "Contacts Folder", onClick: () => { UI.toast("Contacts folders are managed in Contacts."); } },
        { label: "Calendar", shortcut: "nl", onClick: () => { if (window.App) App.showApp("calendar"); if (window.CalendarApp) CalendarApp.newAppointment(); } },
        { label: "Task Folder", onClick: () => { UI.toast("Task folders are managed in Tasks."); } }
      ]);
    });

    // mail toolbar binding
    if (tb) {
      const ctl = {
        getSelectedRows: () => selectedRows(),
        afterChange: () => { refreshListDomOnly(); },
        reapplyColumns: () => { renderMailRows(true); },
        resort: () => { refreshListDomOnly(); },
        readMore: () => {
          const sc = $("#msg-list");
          if (sc) sc.scrollTop += Math.max(100, Math.floor(sc.clientHeight * 0.8));
        }
      };
      bindToolbar(tb, ctl);
      // keep an easy handle for manual updates
      window.__mailCtl = ctl;
    }

    // list selection + open
    const listEl = $("#msg-list");
    listEl.addEventListener("click", (ev) => {
      const rowEl = ev.target.closest(".msg-row");
      if (!rowEl) return;
      const id = rowEl.getAttribute("data-id");
      if (ev.shiftKey && S.lastSelId) {
        const ids = Array.from(listEl.querySelectorAll(".msg-row")).map((e) => e.getAttribute("data-id"));
        const a = ids.indexOf(S.lastSelId), b = ids.indexOf(id);
        if (a >= 0 && b >= 0) {
          const [lo, hi] = a < b ? [a, b] : [b, a];
          for (let i = lo; i <= hi; i++) S.selected.add(ids[i]);
        }
      } else if (ev.ctrlKey || ev.metaKey) {
        if (S.selected.has(id)) S.selected.delete(id); else S.selected.add(id);
        S.lastSelId = id;
      } else {
        S.selected.clear(); S.selected.add(id); S.lastSelId = id;
      }
      // update selection visuals + toolbar
      applyRowClasses(listEl);
      updateMailToolbar();
      if (S.readingPane !== "off") {
        const sel = selectedRows();
        if (sel.length === 1 && sel[0].unread) setRowsUnread([sel[0]], false);
        else renderReadingPane();
      }
    });
    listEl.addEventListener("dblclick", (ev) => {
      const rowEl = ev.target.closest(".msg-row");
      if (!rowEl) return;
      const row = findRow(rowEl.getAttribute("data-id"));
      if (row) openMessage(row);
    });
    listEl.addEventListener("scroll", () => {
      if (listEl.scrollTop + listEl.clientHeight >= listEl.scrollHeight - 60 && S.limit < S.rows.length) {
        S.limit += 100;
        renderMailRows(true);
        updateMeta();
      }
    });

    // keyboard: Enter opens selected, Delete deletes selected
    document.addEventListener("keydown", (ev) => {
      if (!window.App || !App.isAppActive || !App.isAppActive("mail")) return;
      const tag = (ev.target && ev.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || (ev.target && ev.target.isContentEditable)) return;
      if (S.selected.size === 1 && ev.key === "Enter") {
        const row = findRow(Array.from(S.selected)[0]);
        if (row) { ev.preventDefault(); openMessage(row); }
      } else if (ev.key === "Delete" && S.selected.size) {
        ev.preventDefault();
        deleteRows(selectedRows()).then(() => refreshListDomOnly());
      }
    });

    // initial folder render
    S.folderId = "2";
    refreshCurrentFolder();
  }

  function onShow() {
    MailApp.updateTitleFromShell();
  }

  return {
    init: init,
    state: S,
    selectFolder: selectFolder,
    search: search,
    openMessageById: openMessageById,
    openMessage: openMessage,
    getBodyEntry: getBodyEntry,
    addMessage: addMessage,
    removeRow: removeRow,
    registerExtraBody: (id, entry) => { S.extraBodies.set(String(id), entry); },
    markUnreadRow: async (row) => { await setRowsUnread([row], true); },
    refreshListDomOnly: refreshListDomOnly,
    updateFolderUI: updateFolderUI,
    refresh: () => refreshCurrentFolder(),
    title: () => folderTitle(MailStore.folderById(S.folderId)),
    updateTitleFromShell: () => { updateTitle(); },
    quoteBody: async (row) => {
      try { const entry = await getBodyEntry(row); return entry; } catch (e) { return null; }
    },
    newTagDialog: newTagDialog,
    newFolderDialog: newFolderDialog
  };
})();

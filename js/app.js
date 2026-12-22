/* Wave application shell: top bar, search, app tabs (Mail / Contacts / Calendar / Tasks /
 * Preferences), dynamic tabs (message / search / compose), sign-out overlay. */
window.App = (function () {
  "use strict";
  const $ = UI.$, $$ = UI.$$, esc = UI.esc;
  const CAT = window.MailStore.catalog || {};

  const S = {
    app: "mail",         // active permanent app when no dynamic tab is selected
    dyn: [],             // dynamic tab records, in tab-strip order
    activeDyn: null,
    dynSeq: 0,
    searchTarget: "mail"
  };
  const VIEWS = { mail: "#view-mail", contacts: "#view-contacts", calendar: "#view-calendar", tasks: "#view-tasks", prefs: "#view-prefs" };
  const TITLE_SUFFIX = { mail: "Mail", contacts: "Contacts", calendar: "Calendar", tasks: "Tasks", prefs: "Preferences" };

  function mod(name) {
    if (name === "mail") return window.MailApp;
    if (name === "contacts") return window.ContactsApp;
    if (name === "calendar") return window.CalendarApp;
    if (name === "tasks") return window.TasksApp;
    if (name === "prefs") return window.PrefsApp;
    return null;
  }
  function modTitle(name) {
    const m = mod(name);
    if (m && typeof m.title === "function") {
      const t = m.title();
      if (t) return t;
    }
    return (CAT.appName || "Webmail") + ": " + (TITLE_SUFFIX[name] || name);
  }

  /* ---------- permanent apps ---------- */
  function showApp(name) {
    if (!VIEWS[name]) name = "mail";
    S.app = name;
    S.activeDyn = null;
    $$(".appview").forEach((v) => { v.hidden = true; });
    const view = $(VIEWS[name]);
    if (view) view.hidden = false;
    $$("#apptabs-list > .apptab").forEach((b) => {
      const on = b.getAttribute("data-app") === name;
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    document.title = modTitle(name);
    const m = mod(name);
    if (m && typeof m.onShow === "function") m.onShow();
    document.title = modTitle(name);
  }

  /* ---------- dynamic tabs ---------- */
  function activateDyn(tab) {
    if (!tab || !tab.el) return;
    S.activeDyn = tab;
    $$(".appview").forEach((v) => { v.hidden = true; });
    tab.el.hidden = false;
    $$("#apptabs-list > .apptab").forEach((b) => b.setAttribute("aria-selected", "false"));
    tab.btn.setAttribute("aria-selected", "true");
    document.title = tab.title || "";
    if (typeof tab.onShow === "function") tab.onShow();
  }

  function openDynamic(opts) {
    opts = opts || {};
    const id = "dyn" + (++S.dynSeq);
    const type = opts.type || "dyn";
    const prev = S.activeDyn || null;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "apptab apptab--dynamic apptab--" + type;
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", "false");
    btn.setAttribute("data-dyn", id);
    btn.innerHTML = '<span class="apptab__label">' + esc(opts.label || "Tab") + "</span>" +
      '<span class="apptab__close" role="button" aria-label="Close tab" title="Close">×</span>';
    const el = document.createElement("section");
    el.className = "appview appview--dyn appview--" + type;
    el.setAttribute("data-app", type);
    el.hidden = true;
    el.innerHTML = opts.html || "";
    $("#apptabs-list").appendChild(btn);
    $("#shell").appendChild(el);

    const tab = {
      id: id, type: type, label: opts.label || "Tab", title: opts.title || "",
      el: el, btn: btn, prev: prev, opts: opts,
      onClose: opts.onClose || null, beforeClose: opts.beforeClose || null
    };
    S.dyn.push(tab);
    btn.addEventListener("click", (ev) => {
      const closeHit = ev.target.closest(".apptab__close");
      if (closeHit) { ev.stopPropagation(); requestClose(tab); return; }
      activateDyn(tab);
    });
    activateDyn(tab);
    if (typeof opts.build === "function") {
      try { opts.build(el, tab); } catch (e) { console.error("openDynamic build failed", e); }
    }
    if (opts.label && el && document.title === (opts.title || "")) document.title = opts.title || "";
    return tab;
  }

  function requestClose(tab) {
    if (!tab) return;
    if (typeof tab.beforeClose === "function") {
      let ok = false;
      try { ok = tab.beforeClose() === true; } catch (e) { ok = true; }
      if (!ok) return;
    }
    closeDynamic(tab, { force: true });
  }

  function closeDynamic(tab, opts) {
    if (!tab) return false;
    if (!(opts && opts.force)) {
      if (typeof tab.beforeClose === "function") {
        let ok = false;
        try { ok = tab.beforeClose() === true; } catch (e) { ok = true; }
        if (!ok) return false;
      }
    }
    const wasActive = S.activeDyn === tab;
    const idx = S.dyn.indexOf(tab);
    if (idx >= 0) S.dyn.splice(idx, 1);
    if (tab.btn && tab.btn.parentNode) tab.btn.parentNode.removeChild(tab.btn);
    if (tab.el && tab.el.parentNode) tab.el.parentNode.removeChild(tab.el);
    if (wasActive) {
      S.activeDyn = null;
      let fallback = tab.prev;
      if (!fallback || S.dyn.indexOf(fallback) === -1) fallback = null;
      if (fallback) {
        activateDyn(fallback);
      } else {
        const m = mod(S.app);
        $$(".appview").forEach((v) => { v.hidden = true; });
        const view = $(VIEWS[S.app]);
        if (view) view.hidden = false;
        $$("#apptabs-list > .apptab").forEach((b) => { b.setAttribute("aria-selected", b.getAttribute("data-app") === S.app ? "true" : "false"); });
        document.title = modTitle(S.app);
        if (m && typeof m.onShow === "function") m.onShow();
        document.title = modTitle(S.app);
      }
    }
    if (typeof tab.onClose === "function") {
      try { tab.onClose(); } catch (e) { console.error("tab onClose failed", e); }
    }
    // If the active dynamic tab was closed and we fell back to a permanent app whose
    // onShow refreshes titles, make sure the title reflects current state.
    if (wasActive) {
      const m2 = S.activeDyn ? null : mod(S.app);
      document.title = S.activeDyn ? document.title : modTitle(S.app);
      if (m2 && typeof m2.onShow === "function") m2.onShow();
    }
    return true;
  }

  function isAppActive(name) {
    return S.activeDyn === null && S.app === name;
  }

  /* ---------- top bar / account menu ---------- */
  function setAccountMenu(open) {
    const menu = $("#account-menu"), btn = $("#account-btn");
    if (!menu || !btn) return;
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
  }
  function wireTopbar() {
    const u = CAT.user || {};
    const nameEl = $("#user-name");
    if (nameEl) nameEl.textContent = u.name || u.login || u.email || "";
    const emailEl = $("#user-email");
    if (emailEl) emailEl.textContent = u.email || u.login || "";
    const srUser = $("#skin_container_username");
    if (srUser) srUser.textContent = "Signed in as " + (u.email || u.login || u.name || "");
    const brand = $("#brand-text");
    if (brand) brand.textContent = CAT.brandText || "astound wave";
    // The live top bar has no account dropdown; clicking the username does nothing.
    document.querySelectorAll(".topbar [data-action], .toplinks [data-action]").forEach((b) => {
      b.addEventListener("click", (ev) => {
        ev.preventDefault();
        const act = b.getAttribute("data-action");
        setAccountMenu(false);
        if (act === "signout") signOut();
        else if (act === "changePassword") changePasswordDialog();
        else if (act === "help") helpDialog();
        else if (act === "modern") UI.toast("Modern Web Client is the classic Wave interface shown here.");
      });
      b.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); b.click(); }
      });
    });
    const form = $("#signin-form");
    if (form) form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const screen = $("#signout-screen");
      if (screen) screen.hidden = true;
      showApp("mail");
      UI.toast("Signed in.");
    });
  }
  function signOut() {
    setAccountMenu(false);
    const screen = $("#signout-screen");
    const email = $("#signin-email");
    if (email) email.value = (CAT.user && CAT.user.email) || "";
    const pw = $("#signin-password");
    if (pw) pw.value = "";
    if (screen) screen.hidden = false;
    if (email) { try { email.focus(); } catch (e) {} }
  }
  function changePasswordDialog() {
    UI.dialog({
      title: "Change Password",
      body: '<div class="field"><label for="cp-cur">Current Password:</label><input id="cp-cur" type="password" autocomplete="current-password"></div>' +
        '<div class="field"><label for="cp-new">New Password:</label><input id="cp-new" type="password" autocomplete="new-password"></div>' +
        '<div class="field"><label for="cp-conf">Confirm New Password:</label><input id="cp-conf" type="password" autocomplete="new-password"></div>' +
        '<p class="pref-note">Passwords are changed on the mail server; this offline clone keeps the form local (session only).</p>',
      buttons: [
        { label: "Cancel" },
        { label: "Change Password", primary: true, onClick: (w) => {
          const cur = w.querySelector("#cp-cur").value, nw = w.querySelector("#cp-new").value, cf = w.querySelector("#cp-conf").value;
          if (!cur) { UI.toast("Please enter your current password."); return false; }
          if (!nw) { UI.toast("Please enter a new password."); return false; }
          if (nw !== cf) { UI.toast("New passwords do not match."); return false; }
          UI.toast("Password changed (session only).");
        } }
      ]
    });
  }
  function helpDialog() {
    UI.dialog({
      title: "Wave Webmail Help",
      body: '<p><b>' + esc(CAT.appName || "Wave Webmail") + '</b> — Mail, Contacts, Calendar, Tasks and Preferences.</p>' +
        '<p>This is a self-contained front-end snapshot of the captured Wave mailbox. Session changes (read/unread, move, delete, flag, new contacts, drafts, sent messages, appointments and tasks) are kept in memory until the page is reloaded.</p>' +
        '<p>Mail tips: double-click a message to open it; use <b>New Message</b> to compose; open <b>Preferences</b> to browse account settings.</p>',
      buttons: [{ label: "Close", primary: true }]
    });
  }

  /* ---------- search ---------- */
  function wireSearch() {
    const form = $("#search-form"), input = $("#search-input"), menuBtn = $("#search-menu");
    if (form && input) {
      form.addEventListener("submit", (ev) => {
        ev.preventDefault();
        const q = input.value.trim();
        if (!q) { UI.toast("Enter a search term."); input.focus(); return; }
        if (S.searchTarget === "contacts" && window.ContactsApp && typeof ContactsApp.search === "function") {
          if (window.App && App.showApp) App.showApp("contacts");
          ContactsApp.search(q);
        } else if (window.MailApp) {
          MailApp.search(q);
        }
      });
    }
    if (menuBtn) {
      menuBtn.addEventListener("click", () => {
        UI.openMenu(menuBtn, [
          { label: "Mail", checked: S.searchTarget === "mail", onClick: () => { S.searchTarget = "mail"; updateSearchTarget(); } },
          { label: "Contacts", checked: S.searchTarget === "contacts", onClick: () => { S.searchTarget = "contacts"; updateSearchTarget(); } },
          { label: "Appointments", checked: S.searchTarget === "appointments", onClick: () => { S.searchTarget = "appointments"; updateSearchTarget(); } },
          { label: "Tasks", checked: S.searchTarget === "tasks", onClick: () => { S.searchTarget = "tasks"; updateSearchTarget(); } },
          { separator: true },
          { label: "Include Shared Items", checked: !!S.includeShared, onClick: () => { S.includeShared = !S.includeShared; } }
        ]);
      });
    }
  }
  function updateSearchTarget() {
    const names = { mail: "Mail", contacts: "Contacts", appointments: "Appointments", tasks: "Tasks" };
    const labelText = names[S.searchTarget] || "Mail";
    const label = $("#search-type-label");
    if (label) label.textContent = labelText;
    const menuBtn = $("#search-menu");
    if (menuBtn) {
      const t = "Search " + labelText;
      menuBtn.title = t;
      menuBtn.setAttribute("aria-label", t);
    }
    const input = $("#search-input");
    if (input) input.setAttribute("aria-label", "Search " + labelText.toLowerCase());
  }

  /* ---------- icons hydration ---------- */
  function hydrateIcons() {
    document.querySelectorAll("[data-icon]").forEach((el) => {
      const n = el.getAttribute("data-icon");
      if (window.ICONS && window.ICONS[n] && !el.firstElementChild) el.innerHTML = window.ICONS[n];
    });
  }

  /* ---------- refresh button ---------- */
  function wireRefresh() {
    const btn = $("#refresh-btn");
    if (!btn) return;
    btn.addEventListener("click", () => {
      if (S.activeDyn) {
        if (typeof S.activeDyn.refresh === "function") { S.activeDyn.refresh(); UI.toast("View refreshed."); }
        return;
      }
      const m = mod(S.app);
      if (m && typeof m.refresh === "function") { m.refresh(); UI.toast("View refreshed."); }
    });
  }

  /* ---------- boot ---------- */
  function boot() {
    hydrateIcons();
    wireTopbar();
    wireSearch();
    updateSearchTarget();
    wireRefresh();
    $$("#apptabs-list > .apptab[data-app]").forEach((b) => {
      b.addEventListener("click", () => showApp(b.getAttribute("data-app")));
    });
    // keyboard shortcuts handled by modules; Escape closes account menu too
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") setAccountMenu(false);
    });

    if (window.MailApp && typeof MailApp.init === "function") MailApp.init();
    if (window.ContactsApp && typeof ContactsApp.init === "function") ContactsApp.init();
    if (window.CalendarApp && typeof CalendarApp.init === "function") CalendarApp.init();
    if (window.TasksApp && typeof TasksApp.init === "function") TasksApp.init();
    if (window.PrefsApp && typeof PrefsApp.init === "function") PrefsApp.init();

    // Keep static shell labels in step with the editable catalog app name.
    const signoutTitle = $(".signout__title");
    if (signoutTitle) signoutTitle.textContent = CAT.appName || "Wave Webmail";
    updateSearchTarget();

    showApp("mail");
    // deep link: index.html#msg=<folderId>:<messageId> (Open in a separate window)
    const m = /^#msg=([^:]+):(.+)$/.exec(location.hash || "");
    if (m && window.MailApp && typeof MailApp.openMessageById === "function") {
      setTimeout(() => { MailApp.openMessageById(decodeURIComponent(m[1]), decodeURIComponent(m[2])); }, 30);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  return {
    openDynamic: openDynamic,
    closeDynamic: closeDynamic,
    requestClose: requestClose,
    showApp: showApp,
    isAppActive: isAppActive,
    setTitle: (t) => { document.title = t; },
    getActiveDynamic: () => S.activeDyn,
    state: S,
    signOut: signOut
  };
})();

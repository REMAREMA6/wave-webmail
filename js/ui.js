/* Shared UI helpers: formatting, dropdown menus, modal dialogs, toast. */
window.UI = (function () {
  "use strict";
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const ESC_MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ESC_MAP[c]);

  const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const pad2 = (n) => (n < 10 ? "0" + n : "" + n);
  const h12 = (d) => {
    let h = d.getHours();
    const ap = h >= 12 ? "PM" : "AM";
    h = h % 12 || 12;
    return { h, ap };
  };

  function formatListDate(ms, nowMs) {
    if (!ms) return "";
    const d = new Date(ms), n = new Date(nowMs || Date.now());
    const hm = h12(d);
    const time = hm.h + ":" + pad2(d.getMinutes()) + " " + hm.ap;
    if (d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate()) return time;
    if (d.getFullYear() === n.getFullYear()) return SHORT[d.getMonth()] + " " + pad2(d.getDate());
    return (d.getMonth() + 1) + "/" + d.getDate() + "/" + d.getFullYear();
  }

  function formatFullDate(ms) {
    if (!ms) return "";
    const d = new Date(ms);
    const hm = h12(d);
    return LONG[d.getMonth()] + " " + d.getDate() + ", " + d.getFullYear() + " " + hm.h + ":" + pad2(d.getMinutes()) + " " + hm.ap;
  }

  function formatSize(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + " B";
    if (n < 1024 * 1024) return Math.round(n / 1024) + " KB";
    return Math.round(n / (1024 * 1024)) + " MB";
  }

  function formatClock(ms) {
    const d = new Date(ms || Date.now());
    const hm = h12(d);
    return hm.h + ":" + pad2(d.getMinutes()) + " " + hm.ap;
  }

  /* ---------- toast ---------- */
  let toastTimer = null;
  function toast(msg, ms) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, ms || 2400);
  }

  /* ---------- dropdown menus ---------- */
  const openMenus = []; // {el, anchor, parentItem}
  function closeMenus() {
    while (openMenus.length) {
      const m = openMenus.pop();
      if (m.el && m.el.parentNode) m.el.parentNode.removeChild(m.el);
      if (m.anchor && m.anchor.__menuOpen) m.anchor.__menuOpen = false;
    }
  }

  function placeMenu(el, anchor, side) {
    const r = anchor.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight;
    const mw = el.offsetWidth, mh = el.offsetHeight;
    let x, y;
    if (side === "right") {
      x = r.right + 1; y = r.top - 3;
      if (x + mw > vw - 4) x = r.left - mw - 1;
    } else {
      x = r.left; y = r.bottom + 1;
      if (x + mw > vw - 4) x = Math.max(4, vw - mw - 4);
    }
    if (y + mh > vh - 4) y = Math.max(4, vh - mh - 4);
    el.style.left = Math.max(4, x) + "px";
    el.style.top = Math.max(4, y) + "px";
  }

  function buildMenu(items, parentItem) {
    const el = document.createElement("div");
    el.className = "menu";
    el.setAttribute("role", "menu");
    items.forEach((it) => {
      if (it === "-" || it.divider) { const sep = document.createElement("div"); sep.className = "menu__sep"; el.appendChild(sep); return; }
      if (it.header) { const h = document.createElement("div"); h.className = "menu__header"; h.textContent = it.header; el.appendChild(h); return; }
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "menu__item" + (it.checked ? " is-checked" : "") + (it.iconOnly ? " menu__item--icon" : "");
      btn.disabled = !!it.disabled;
      btn.setAttribute("role", "menuitem");
      if (it.submenu && it.submenu.length) btn.setAttribute("aria-haspopup", "true");
      btn.innerHTML =
        (it.icon ? '<span class="menu__icon">' + (window.ICONS[it.icon] || "") + "</span>" : "") +
        '<span class="menu__label">' + esc(it.label) + "</span>" +
        (it.shortcut ? '<span class="menu__shortcut">[' + esc(it.shortcut) + "]</span>" : "") +
        (it.submenu && it.submenu.length ? '<span class="menu__arrow">▸</span>' : "");
      btn.addEventListener("mouseenter", () => {
        // close deeper submenus belonging to this item's siblings
        const idx = openMenus.findIndex((m) => m.parentItem === btn);
        if (idx >= 0) {
          while (openMenus.length > idx) { const m = openMenus.pop(); if (m.el.parentNode) m.el.parentNode.removeChild(m.el); }
        } else {
          // close open submenus opened from this menu level
          const myMenu = openMenus.find((m) => m.el === el);
          if (myMenu) {
            const myIdx = openMenus.indexOf(myMenu);
            while (openMenus.length > myIdx + 1) { const m = openMenus.pop(); if (m.el.parentNode) m.el.parentNode.removeChild(m.el); }
          }
        }
        if (it.submenu && it.submenu.length && !btn.disabled) openSubmenu(btn, it.submenu, el);
      });
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (btn.disabled) return;
        if (it.submenu && it.submenu.length) { openSubmenu(btn, it.submenu, el); return; }
        closeMenus();
        if (typeof it.onClick === "function") it.onClick(ev);
      });
      el.appendChild(btn);
    });
    return el;
  }

  function openSubmenu(btn, items, parentEl) {
    const sub = buildMenu(items, null);
    document.body.appendChild(sub);
    // register with parentItem = btn so hover logic works
    sub.__parentBtn = btn;
    openMenus.push({ el: sub, anchor: btn, parentItem: btn });
    placeMenu(sub, btn, "right");
    // mark record with parentItem after creation for cleanup logic
    openMenus[openMenus.length - 1].parentItem = btn;
  }

  function openMenu(anchor, items, opts) {
    opts = opts || {};
    const wasOpen = anchor.__menuOpen;
    closeMenus();
    if (wasOpen && !opts.force) return;
    const el = buildMenu(items, null);
    el.__anchor = anchor;
    document.body.appendChild(el);
    openMenus.push({ el, anchor, parentItem: null });
    anchor.__menuOpen = true;
    placeMenu(el, anchor, opts.side || "below");
  }

  // global cleanup listeners (registered once)
  document.addEventListener("mousedown", (ev) => {
    if (!openMenus.length) return;
    for (const m of openMenus) if (m.el.contains(ev.target)) return;
    const anchorHit = openMenus.some((m) => m.anchor && m.anchor.contains(ev.target));
    if (anchorHit) return; // anchor's own click handler toggles
    closeMenus();
  }, true);
  window.addEventListener("resize", closeMenus);
  window.addEventListener("blur", closeMenus);

  /* ---------- modal dialog ---------- */
  let dialogEl = null;
  function closeDialog() {
    if (dialogEl && dialogEl.parentNode) dialogEl.parentNode.removeChild(dialogEl);
    dialogEl = null;
  }
  function dialog(opt) {
    closeDialog();
    const wrap = document.createElement("div");
    wrap.className = "modal";
    const buttons = opt.buttons || [{ label: "Close" }];
    wrap.innerHTML =
      '<div class="modal__card" role="dialog" aria-modal="true" aria-label="' + esc(opt.title || "") + '">' +
        '<div class="modal__head"><span class="modal__title">' + esc(opt.title || "") + '</span>' +
          '<button type="button" class="modal__close" aria-label="Close">×</button></div>' +
        '<div class="modal__body">' + (opt.body || "") + '</div>' +
        '<div class="modal__foot"></div>' +
      "</div>";
    const foot = wrap.querySelector(".modal__foot");
    buttons.forEach((b) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn" + (b.primary ? " btn--primary" : "");
      btn.textContent = b.label;
      btn.addEventListener("click", () => {
        const stay = b.onClick && b.onClick(wrap) === false;
        if (!stay) closeDialog();
      });
      foot.appendChild(btn);
    });
    wrap.querySelector(".modal__close").addEventListener("click", closeDialog);
    wrap.addEventListener("mousedown", (ev) => { if (ev.target === wrap) closeDialog(); });
    document.body.appendChild(wrap);
    dialogEl = wrap;
    const first = wrap.querySelector("input, textarea, select, .btn--primary, .btn");
    if (first) first.focus();
    return wrap;
  }

  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      if (openMenus.length) { closeMenus(); ev.stopPropagation(); return; }
      if (dialogEl) { closeDialog(); ev.stopPropagation(); }
    }
  }, true);

  return { $, $$, esc, formatListDate, formatFullDate, formatSize, formatClock, toast, openMenu, closeMenus, dialog, closeDialog };
})();

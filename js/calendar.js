/* Wave Calendar application — Day / Work Week / Week / Month views over the
 * captured calendar plus session appointments (double-click a day or use New Appointment). */
window.CalendarApp = (function () {
  "use strict";
  const $ = UI.$, $$ = UI.$$, esc = UI.esc, I = window.ICONS;
  const SNAP = (window.MailStore.catalog.snapshot && window.MailStore.catalog.snapshot.now) || Date.now();
  const BASE_NOW = new Date(SNAP);
  const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const VIEW_LABEL = { day: "Day", workWeek: "Work Week", week: "Week", month: "Month", list: "List" };

  const S = {
    events: [],
    selectedId: null,
    date: new Date(BASE_NOW.getFullYear(), BASE_NOW.getMonth(), BASE_NOW.getDate()),
    view: "workWeek",
    miniY: BASE_NOW.getFullYear(),
    miniM: BASE_NOW.getMonth(),
    showCalendar: true,
    initialized: false,
    seq: 0
  };

  function appName() { return (window.MailStore.catalog && MailStore.catalog.appName) || "Wave Webmail"; }
  function pref(k, d) { return (window.MailStore && MailStore.pref && MailStore.pref(k, d)) || d; }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function dayKey(d) { return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
  function parseDay(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
    if (!m) return new Date(S.date.getTime());
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  function addDays(d, n) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }
  function atMidnight(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function startOfWeek(d, firstDay) {
    const x = atMidnight(d);
    return addDays(x, -(((x.getDay() - firstDay) + 7) % 7));
  }
  function workWeekDays(d) {
    const x = atMidnight(d), dow = x.getDay();
    const monday = addDays(x, dow === 0 ? -6 : 1 - dow);
    return [0, 1, 2, 3, 4].map((n) => addDays(monday, n));
  }
  function h12(h, m) { const ap = h >= 12 ? "PM" : "AM"; const hh = h % 12 || 12; return hh + ":" + pad2(m) + " " + ap; }
  function dateTimeLabel(ms) {
    const d = new Date(ms);
    return MONTHS[d.getMonth()].slice(0, 3) + " " + d.getDate() + ", " + h12(d.getHours(), d.getMinutes());
  }
  function shortDate(ms) {
    if (!ms) return "";
    const d = new Date(ms);
    return pad2(d.getMonth() + 1) + "/" + pad2(d.getDate()) + "/" + String(d.getFullYear()).slice(-2);
  }
  function inputDate(ms) { const d = new Date(ms); return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
  function inputTime(ms) { const d = new Date(ms); return pad2(d.getHours()) + ":" + pad2(d.getMinutes()); }
  function readDate(dateStr, timeStr, fallback) {
    const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ""));
    const tm = /^(\d{1,2}):(\d{2})/.exec(String(timeStr || ""));
    if (!dm) return fallback;
    return new Date(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), tm ? Number(tm[1]) : 9, tm ? Number(tm[2]) : 0);
  }

  /* ---------- event model ---------- */
  function normalizeEvent(x, i) {
    if (!x || typeof x !== "object") return null;
    let start = Number(x.start || x.d || 0);
    let end = Number(x.end || 0);
    if (!start) {
      const comp = (x.comp && x.comp[0]) || {};
      if (comp.dtstart) start = Number(comp.dtstart);
    }
    if (!start) return null;
    if (!end) {
      const dur = parseDuration(x.dur);
      end = start + (dur || 60 * 60000);
    }
    return {
      id: String(x.id || ("ev-captured-" + i)),
      subject: String(x.subject || x.name || x.su || "(No Subject)"),
      start: start, end: end,
      loc: String(x.loc || x.location || ""),
      notes: String(x.notes || x.fr || ""),
      allDay: !!x.allDay,
      calendar: "Calendar"
    };
  }
  function parseDuration(d) {
    if (!d) return 60 * 60000;
    if (typeof d === "number") return d * 60000;
    const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(d));
    if (!m) return 60 * 60000;
    return ((Number(m[1] || 0) * 24 + Number(m[2] || 0)) * 60 + Number(m[3] || 0)) * 60000;
  }
  function loadEvents() {
    const raw = (MailStore.prefs && Array.isArray(MailStore.prefs.calendar)) ? MailStore.prefs.calendar : [];
    S.events = raw.map(normalizeEvent).filter(Boolean);
    // Prefer list-style view for the compact captured preference; month/workWeek both work.
    const init = String(pref("zimbraPrefCalendarInitialView", "workWeek"));
    S.view = VIEW_LABEL[init] ? init : "workWeek";
  }
  function saveEvents() {
    if (!MailStore.prefs) return;
    MailStore.prefs.calendar = S.events.map((e) => ({
      id: e.id, subject: e.subject, start: e.start, end: e.end,
      loc: e.loc, notes: e.notes, allDay: e.allDay, calendar: e.calendar
    }));
  }
  function eventsOnDay(day) {
    if (!S.showCalendar) return [];
    const start = day.getTime(), end = addDays(day, 1).getTime();
    return S.events.filter((e) => e.start < end && e.end > start).sort((a, b) => a.start - b.start);
  }
  function selectedEvent() { return S.events.find((e) => e.id === S.selectedId) || null; }

  /* ---------- title + toolbar ---------- */
  function visibleDays() {
    if (S.view === "day") return [atMidnight(S.date)];
    if (S.view === "week") {
      const first = Number(pref("zimbraPrefCalendarFirstDayOfWeek", 0)) || 0;
      const start = startOfWeek(S.date, first);
      return [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(start, n));
    }
    return workWeekDays(S.date);
  }
  function mdy(d) { return (d.getMonth() + 1) + "/" + d.getDate(); }
  function shortRange() {
    if (S.view === "month") return MONTHS[S.date.getMonth()] + " " + S.date.getFullYear();
    if (S.view === "list") return "List";
    const days = visibleDays();
    const a = days[0], b = days[days.length - 1];
    if (S.view === "day") return mdy(a);
    return mdy(a) + " - " + mdy(b);
  }
  function rangeTitle() {
    if (S.view === "month") return MONTHS[S.date.getMonth()] + " " + S.date.getFullYear();
    if (S.view === "list") return "Appointments";
    const days = visibleDays();
    const a = days[0], b = days[days.length - 1];
    if (S.view === "day") return DOW[a.getDay()] + ", " + MONTHS[a.getMonth()] + " " + a.getDate() + ", " + a.getFullYear();
    if (a.getMonth() === b.getMonth()) return MONTHS[a.getMonth()] + " " + a.getDate() + " – " + b.getDate() + ", " + a.getFullYear();
    return MONTHS[a.getMonth()].slice(0, 3) + " " + a.getDate() + " – " + MONTHS[b.getMonth()].slice(0, 3) + " " + b.getDate() + ", " + a.getFullYear();
  }
  function title() { return appName() + ": " + shortRange(); }
  function renderToolbar() {
    const el = $("#calendar-toolbar");
    if (!el) return;
    const has = !!selectedEvent();
    el.innerHTML =
      '<button class="tb-btn" data-cal-act="delete" title="Delete selected item(s)" ' + (has ? "" : "disabled") + '>' + I.trash + 'Delete</button>' +
      '<button class="tb-btn tb-btn--icon" data-cal-act="move" title="Move selected item(s)" aria-haspopup="true" disabled>' + I.move + '</button>' +
      '<button class="tb-btn tb-btn--icon" data-cal-act="tag" title="Tag selected item(s)" aria-haspopup="true" disabled>' + I.tag + '</button>' +
      '<button class="tb-btn tb-btn--icon" data-cal-act="print" title="Print calendar">' + I.print + '</button>' +
      '<button class="tb-btn tb-btn--plain" data-cal-act="today" title="Show the calendar for today [y]">Today</button>' +
      '<span class="tb-spacer"></span>' +
      '<div class="cal-nav"><button type="button" data-cal-nav="prev" title="Previous" aria-label="Previous">&lsaquo;</button>' +
        '<span class="cal-toolbar-title">' + esc(shortRange()) + '</span>' +
        '<button type="button" data-cal-nav="next" title="Next" aria-label="Next">&rsaquo;</button></div>' +
      '<span class="tb-spacer"></span>' +
      '<div class="cal-views" role="group" aria-label="Calendar views">' +
        ["day", "workWeek", "week", "month", "list"].map((v) =>
          '<button type="button" class="tb-btn tb-btn--plain cal-view-btn' + (S.view === v ? " is-active" : "") + '" data-cal-view="' + v + '" title="Show ' + esc(VIEW_LABEL[v]) + ' view">' + esc(VIEW_LABEL[v]) + "</button>"
        ).join("") +
      '</div>';
    el.querySelectorAll("[data-cal-act]").forEach((b) => b.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const act = b.getAttribute("data-cal-act");
      if (act === "delete") deleteSelected();
      else if (act === "today") goToday();
      else if (act === "print") { try { window.print(); } catch (e) {} }
    }));
    el.querySelectorAll("[data-cal-nav]").forEach((b) => b.addEventListener("click", () => shiftDate(b.getAttribute("data-cal-nav") === "next" ? 1 : -1)));
    el.querySelectorAll("[data-cal-view]").forEach((b) => b.addEventListener("click", () => setView(b.getAttribute("data-cal-view"))));
  }
  function openViewMenu(btn) {
    UI.openMenu(btn, [
      { header: "Calendar View" },
      { label: "Day", checked: S.view === "day", onClick: () => setView("day") },
      { label: "Work Week", checked: S.view === "workWeek", onClick: () => setView("workWeek") },
      { label: "Week", checked: S.view === "week", onClick: () => setView("week") },
      { label: "Month", checked: S.view === "month", onClick: () => setView("month") },
      { label: "List", checked: S.view === "list", onClick: () => setView("list") }
    ]);
  }
  function setView(v) { S.view = v; renderAll(); }
  function shiftDate(dir) {
    if (S.view === "month" || S.view === "list") S.date = new Date(S.date.getFullYear(), S.date.getMonth() + dir, 1);
    else if (S.view === "day") S.date = addDays(S.date, dir);
    else S.date = addDays(S.date, dir * 7);
    S.selectedId = null;
    S.miniY = S.date.getFullYear(); S.miniM = S.date.getMonth();
    renderAll();
  }
  function goToday() {
    S.date = new Date(BASE_NOW.getFullYear(), BASE_NOW.getMonth(), BASE_NOW.getDate());
    S.miniY = S.date.getFullYear(); S.miniM = S.date.getMonth();
    S.selectedId = null;
    renderAll();
  }

  /* ---------- mini month + calendars sidebar ---------- */
  function renderMini() {
    const el = $("#cal-mini");
    if (!el) return;
    const first = Number(pref("zimbraPrefCalendarFirstDayOfWeek", 0)) || 0;
    const start = startOfWeek(new Date(S.miniY, S.miniM, 1), first);
    const todayKey = dayKey(BASE_NOW), selectedKey = dayKey(S.date);
    let html = '<div class="cal-mini__head"><span>' + MONTHS[S.miniM] + " " + S.miniY + '</span><span class="cal-mini__nav">' +
      '<button type="button" data-mini-nav="-1" title="Previous month">&lsaquo;</button>' +
      '<button type="button" data-mini-nav="1" title="Next month">&rsaquo;</button></span></div>' +
      '<div class="cal-mini__grid">';
    for (let i = 0; i < 7; i++) html += '<div class="cal-mini__dow">' + DOW[(first + i) % 7].slice(0, 1) + "</div>";
    for (let i = 0; i < 42; i++) {
      const d = addDays(start, i), k = dayKey(d);
      const cls = "cal-mini__day" + (d.getMonth() !== S.miniM ? " cal-mini__day--other" : "") +
        (k === todayKey ? " cal-mini__day--today" : "") + (k === selectedKey ? " cal-mini__day--selected" : "");
      html += '<button type="button" class="' + cls + '" data-mini-date="' + k + '">' + d.getDate() + "</button>";
    }
    el.innerHTML = html + "</div>";
  }
  function renderCalendarList() {
    const el = $("#cal-list");
    if (!el) return;
    el.innerHTML = '<div class="cal-list-row"><input type="checkbox" id="cal-toggle" ' + (S.showCalendar ? "checked" : "") + '><span class="cal-swatch"></span><label for="cal-toggle">Calendar</label></div>';
    const cb = $("#cal-toggle", el);
    if (cb) cb.addEventListener("change", () => { S.showCalendar = !!cb.checked; renderAll(); });
  }

  /* ---------- grid rendering ---------- */
  function eventButtonHtml(e, cls) {
    return '<button type="button" class="' + cls + '" data-event="' + esc(e.id) + '" aria-selected="' + (e.id === S.selectedId ? "true" : "false") + '" title="' + esc(e.subject + (e.loc ? " — " + e.loc : "")) + '">' + esc(e.subject) + "</button>";
  }
  function renderMonth() {
    const first = Number(pref("zimbraPrefCalendarFirstDayOfWeek", 0)) || 0;
    const start = startOfWeek(new Date(S.date.getFullYear(), S.date.getMonth(), 1), first);
    const todayKey = dayKey(BASE_NOW);
    let html = '<div class="cal-scroll"><div class="cal-month">';
    for (let i = 0; i < 7; i++) html += '<div class="cal-month__dow">' + DOW[(first + i) % 7] + "</div>";
    for (let i = 0; i < 42; i++) {
      const d = addDays(start, i), k = dayKey(d);
      const cls = "cal-month__cell" + (d.getMonth() !== S.date.getMonth() ? " cal-month__cell--other" : "") + (k === todayKey ? " cal-month__cell--today" : "");
      const evs = eventsOnDay(d);
      html += '<div class="' + cls + '" data-date="' + k + '">' +
        '<div style="display:flex;justify-content:space-between;align-items:center"><span class="cal-month__num">' + d.getDate() + '</span>' +
        '<button type="button" class="cal-mini__day" data-new-date="' + k + '" title="New appointment" style="width:16px;height:16px;line-height:14px;font-size:12px;color:#777">+</button></div>' +
        evs.map((e) => eventButtonHtml(e, "cal-event")).join("") + "</div>";
    }
    return html + "</div></div>";
  }
  function renderWeekOrDay() {
    const days = visibleDays();
    const startHour = 1;
    let endHour = 24;
    const hourCount = endHour - startHour;
    const pxPerHour = 38;
    const todayKey = dayKey(BASE_NOW);
    let html = '<div class="cal-scroll"><div class="cal-week" style="--days:' + days.length + '">';
    html += '<div class="cal-week__head"><div></div>' + days.map((d) =>
      '<div class="' + (dayKey(d) === todayKey ? "cal-week__today" : "") + '">' + DOW[d.getDay()] + ", " + MONTHS[d.getMonth()].slice(0, 3) + " " + d.getDate() + "</div>").join("") + "</div>";
    html += '<div class="cal-week__allday"><div class="cal-week__allday-label">All Day</div>' + days.map((d) => {
      const evs = eventsOnDay(d).filter((e) => e.allDay || (e.end - e.start) >= 20 * 3600000);
      return '<div class="cal-week__allday-cell">' + evs.map((e) => eventButtonHtml(e, "cal-event")).join("") + "</div>";
    }).join("") + "</div>";
    html += '<div class="cal-week__grid"><div class="cal-week__hours">';
    for (let h = startHour; h < endHour; h++) html += '<div class="cal-week__hour-label" style="height:' + pxPerHour + 'px">' + h12(h, 0) + "</div>";
    html += "</div>";
    days.forEach((d) => {
      const k = dayKey(d), dayStart = d.getTime(), dayEnd = addDays(d, 1).getTime();
      const evs = eventsOnDay(d).filter((e) => !(e.allDay || (e.end - e.start) >= 20 * 3600000));
      let evHtml = "";
      evs.forEach((e) => {
        const sMs = Math.max(e.start, dayStart), eMs = Math.min(e.end, dayEnd);
        const totalMin = (eMs - sMs) / 60000;
        if (totalMin <= 0) return;
        const startMin = (sMs - dayStart) / 60000;
        const top = Math.max(0, ((startMin - startHour * 60) / 60) * pxPerHour);
        const bottom = Math.min(hourCount * pxPerHour, (((startMin + totalMin) - startHour * 60) / 60) * pxPerHour);
        if (bottom <= 0 || top >= hourCount * pxPerHour) return;
        const h = Math.max(17, bottom - top);
        evHtml += '<button type="button" class="cal-week__event" data-event="' + esc(e.id) + '" aria-selected="' + (e.id === S.selectedId ? "true" : "false") + '" style="top:' + top.toFixed(1) + "px;height:" + h.toFixed(1) + 'px" title="' + esc(e.subject + " — " + dateTimeLabel(e.start)) + '">' +
          esc(h12(new Date(sMs).getHours(), new Date(sMs).getMinutes()) + " " + e.subject) + "</button>";
      });
      html += '<div class="cal-week__col" data-date="' + k + '" style="height:' + (hourCount * pxPerHour) + 'px">' + evHtml + "</div>";
    });
    html += "</div></div></div>";
    return html;
  }
  function renderList() {
    const evs = S.events.slice().sort((a, b) => a.start - b.start);
    const html = evs.length ? evs.map((e) =>
      '<div class="cal-list-row" style="padding:6px 4px;border-bottom:1px solid #ececec;gap:10px">' +
        '<button type="button" class="cal-event" data-event="' + esc(e.id) + '" aria-selected="' + (e.id === S.selectedId ? "true" : "false") + '" style="border-left-color:var(--brand);display:inline-block;width:auto;max-width:420px">' +
        esc(dateTimeLabel(e.start) + " — " + e.subject + (e.loc ? " @ " + e.loc : "")) + "</button></div>").join("")
      : '<div class="cal-agenda">No appointments. Use <b>New Appointment</b> to add one for this session.</div>';
    return '<div class="cal-scroll">' + html + "</div>";
  }
  function renderMain() {
    const el = $("#calendar-body");
    if (!el) return;
    if (S.view === "month") el.innerHTML = renderMonth();
    else if (S.view === "list") el.innerHTML = renderList();
    else el.innerHTML = renderWeekOrDay();
    // clicks on events/cells
    el.querySelectorAll("[data-event]").forEach((btn) => {
      btn.addEventListener("click", (ev) => { ev.stopPropagation(); selectEvent(btn.getAttribute("data-event")); });
      btn.addEventListener("dblclick", (ev) => { ev.stopPropagation(); selectEvent(btn.getAttribute("data-event")); editSelected(); });
    });
    el.querySelectorAll("[data-new-date]").forEach((btn) => {
      btn.addEventListener("click", (ev) => { ev.stopPropagation(); openDialog({ dateKey: btn.getAttribute("data-new-date"), hour: 9 }); });
    });
    el.querySelectorAll(".cal-month__cell").forEach((cell) => {
      cell.addEventListener("click", (ev) => {
        if (ev.target.closest("[data-event],[data-new-date]")) return;
        S.date = parseDay(cell.getAttribute("data-date"));
        S.selectedId = null;
        S.miniY = S.date.getFullYear(); S.miniM = S.date.getMonth();
        renderMini(); renderToolbar(); syncSelection();
      });
      cell.addEventListener("dblclick", (ev) => {
        if (ev.target.closest("[data-event],[data-new-date]")) return;
        openDialog({ dateKey: cell.getAttribute("data-date"), hour: 9 });
      });
    });
    el.querySelectorAll(".cal-week__col").forEach((col) => {
      col.addEventListener("click", (ev) => {
        if (ev.target.closest("[data-event]")) return;
        S.date = parseDay(col.getAttribute("data-date"));
        S.selectedId = null;
        S.miniY = S.date.getFullYear(); S.miniM = S.date.getMonth();
        renderMini(); renderToolbar(); syncSelection();
      });
      col.addEventListener("dblclick", (ev) => {
        if (ev.target.closest("[data-event]")) return;
        const rect = col.getBoundingClientRect();
        const y = ev.clientY - rect.top;
        const startHour = 1;
        const hour = Math.min(23, Math.max(1, startHour + Math.floor(y / 38)));
        openDialog({ dateKey: col.getAttribute("data-date"), hour: hour });
      });
    });
  }
  function syncSelection() {
    $$("#calendar-body [data-event]").forEach((b) => b.setAttribute("aria-selected", b.getAttribute("data-event") === S.selectedId ? "true" : "false"));
  }
  function selectEvent(id) {
    const e = S.events.find((x) => x.id === String(id));
    if (!e) return;
    S.selectedId = e.id;
    S.date = atMidnight(new Date(e.start));
    S.miniY = S.date.getFullYear(); S.miniM = S.date.getMonth();
    syncSelection(); renderMini(); renderToolbar();
  }

  /* ---------- dialogs and mutations ---------- */
  function openDialog(opts) {
    opts = opts || {};
    const editing = opts.event || null;
    let startMs, endMs;
    if (editing) { startMs = editing.start; endMs = editing.end; }
    else {
      const d = opts.dateKey ? parseDay(opts.dateKey) : atMidnight(S.date);
      const hour = opts.hour === undefined ? 9 : opts.hour;
      startMs = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, 0).getTime();
      const dur = parseDuration(pref("zimbraPrefCalendarDefaultApptDuration", "60m"));
      endMs = startMs + (dur || 60 * 60000);
    }
    const we = UI.dialog({
      title: editing ? "Edit Appointment" : "New Appointment",
      body:
        '<div class="cal-dialog-grid">' +
          '<label for="cal-subj">Subject:</label><input id="cal-subj" type="text" value="' + esc(editing ? editing.subject : "") + '" placeholder="Appointment subject">' +
          '<label for="cal-loc">Location:</label><input id="cal-loc" type="text" value="' + esc(editing ? editing.loc : "") + '" placeholder="Optional location">' +
          '<label for="cal-start-d">Start:</label><div class="row2"><input id="cal-start-d" type="date" value="' + inputDate(startMs) + '"><input id="cal-start-t" type="time" value="' + inputTime(startMs) + '"></div>' +
          '<label for="cal-end-d">End:</label><div class="row2"><input id="cal-end-d" type="date" value="' + inputDate(endMs) + '"><input id="cal-end-t" type="time" value="' + inputTime(endMs) + '"></div>' +
          '<label for="cal-all">All Day:</label><div><label class="pref-check"><input id="cal-all" type="checkbox"' + (editing && editing.allDay ? " checked" : "") + '> All day event</label></div>' +
          '<label for="cal-notes">Notes:</label><textarea id="cal-notes" placeholder="Optional notes">' + esc(editing ? editing.notes : "") + "</textarea>" +
        "</div>",
      buttons: [
        { label: "Cancel" },
        { label: editing ? "Save" : "Save", primary: true, onClick: (w) => {
          const subject = (w.querySelector("#cal-subj").value || "").trim();
          if (!subject) { UI.toast("Enter an appointment subject."); return false; }
          let s = readDate(w.querySelector("#cal-start-d").value, w.querySelector("#cal-start-t").value, startMs);
          let e = readDate(w.querySelector("#cal-end-d").value, w.querySelector("#cal-end-t").value, endMs);
          if (w.querySelector("#cal-all").checked) {
            s = readDate(inputDate(s.getTime()), "00:00", s).getTime();
            e = readDate(inputDate(e.getTime()), "23:59", e).getTime();
          } else { s = s.getTime(); e = e.getTime(); }
          if (e <= s) { UI.toast("End time must be after the start time."); return false; }
          const obj = {
            id: editing ? editing.id : ("ev-" + Date.now().toString(36) + "-" + (++S.seq)),
            subject: subject, start: s, end: e,
            loc: (w.querySelector("#cal-loc").value || "").trim(),
            notes: (w.querySelector("#cal-notes").value || "").trim(),
            allDay: w.querySelector("#cal-all").checked, calendar: "Calendar"
          };
          if (editing) {
            const i = S.events.indexOf(editing);
            if (i >= 0) S.events[i] = obj;
          } else S.events.push(obj);
          S.selectedId = obj.id;
          S.date = atMidnight(new Date(obj.start));
          S.miniY = S.date.getFullYear(); S.miniM = S.date.getMonth();
          saveEvents();
          renderAll();
          UI.toast(editing ? "Appointment updated." : "Appointment saved.");
        } }
      ]
    });
    const subj = we && we.querySelector("#cal-subj");
    if (subj) subj.focus();
  }
  function editSelected() {
    const e = selectedEvent();
    if (!e) { UI.toast("Select an appointment first."); return; }
    openDialog({ event: e });
  }
  function deleteSelected() {
    const e = selectedEvent();
    if (!e) { UI.toast("Select an appointment first."); return; }
    const i = S.events.indexOf(e);
    if (i >= 0) S.events.splice(i, 1);
    S.selectedId = null;
    saveEvents();
    renderAll();
    UI.toast("Appointment deleted.");
  }

  function renderAll() {
    renderToolbar();
    renderMini();
    renderCalendarList();
    renderMain();
    if (window.App && App.setTitle) App.setTitle(title());
  }
  function init() {
    if (S.initialized) return;
    S.initialized = true;
    loadEvents();
    const nb = $("#new-appt-btn"), caret = $("#new-appt-caret");
    if (nb) nb.addEventListener("click", () => openDialog());
    if (caret) caret.addEventListener("click", () => UI.openMenu(caret, [
      { header: "New:" },
      { label: "New Appointment", onClick: () => openDialog() },
      { label: "New Task", onClick: () => { if (window.App) App.showApp("tasks"); if (window.TasksApp) TasksApp.newTask(); } }
    ]));
    const mini = $("#cal-mini");
    if (mini) mini.addEventListener("click", (ev) => {
      const nav = ev.target.closest("[data-mini-nav]");
      if (nav) {
        const d = new Date(S.miniY, S.miniM + Number(nav.getAttribute("data-mini-nav")), 1);
        S.miniY = d.getFullYear(); S.miniM = d.getMonth(); renderMini(); return;
      }
      const day = ev.target.closest("[data-mini-date]");
      if (day) {
        S.date = parseDay(day.getAttribute("data-mini-date"));
        S.miniY = S.date.getFullYear(); S.miniM = S.date.getMonth();
        S.selectedId = null;
        renderAll();
      }
    });
    renderAll();
  }
  function onShow() { renderAll(); }
  function refresh() { renderAll(); }

  return {
    init: init, title: title, onShow: onShow, refresh: refresh,
    newAppointment: () => openDialog(),
    state: S
  };
})();

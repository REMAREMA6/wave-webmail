/* Wave Tasks application — captured task list plus session create / edit / complete /
 * delete. Tasks live in MailStore.prefs.tasks until the page is reloaded. */
window.TasksApp = (function () {
  "use strict";
  const $ = UI.$, $$ = UI.$$, esc = UI.esc, I = window.ICONS;
  const STATUSES = ["Not Started", "In Progress", "Waiting on someone else", "Deferred", "Completed"];
  const PRIORITIES = ["High", "Normal", "Low"];
  const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const SNAP_MS = (window.MailStore && MailStore.catalog && MailStore.catalog.snapshot && MailStore.catalog.snapshot.now) || Date.now();
  const BASE_NOW = new Date(SNAP_MS);
  const S = {
    tasks: [], selectedId: null, list: "Tasks", initialized: false, seq: 0,
    miniY: BASE_NOW.getFullYear(), miniM: BASE_NOW.getMonth(), dateKey: dayKey(BASE_NOW)
  };

  function appName() { return (window.MailStore.catalog && MailStore.catalog.appName) || "Wave Webmail"; }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function dayKey(d) { return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
  function parseDay(key) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ""));
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(BASE_NOW.getTime());
  }
  function startOfWeek(d, first) {
    const out = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const diff = (out.getDay() - first + 7) % 7;
    out.setDate(out.getDate() - diff);
    return out;
  }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function pref(k, d) { return (window.MailStore && MailStore.pref && MailStore.pref(k, d)) || d; }
  function parseDue(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  }
  function dueInput(ms) {
    if (!ms) return "";
    const d = new Date(ms);
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }
  function dueLabel(ms) {
    if (!ms) return "";
    const d = new Date(ms);
    return pad2(d.getMonth() + 1) + "/" + pad2(d.getDate()) + "/" + String(d.getFullYear()).slice(-2);
  }
  function completedLabel(ms) {
    if (!ms) return "";
    const d = new Date(ms);
    return pad2(d.getMonth() + 1) + "/" + pad2(d.getDate()) + "/" + String(d.getFullYear()).slice(-2) + " " +
      (d.getHours() < 12 ? "AM" : "PM");
  }
  function normalizeTask(x, i) {
    if (!x || typeof x !== "object") return null;
    const subject = String(x.subject || x.name || x.su || "").trim() || "Untitled Task";
    let status = String(x.status || "Not Started");
    if (status === "NEEDS-ACTION") status = "Not Started";
    else if (status === "IN-PROCESS") status = "In Progress";
    else if (status === "COMPLETED") status = "Completed";
    else if (status === "CANCELLED" || status === "DENY") status = "Deferred";
    if (STATUSES.indexOf(status) < 0) status = "Not Started";
    let priority = String(x.priority || "Normal");
    if (priority === "1") priority = "High";
    else if (priority === "3" || priority === "9") priority = "Low";
    if (PRIORITIES.indexOf(priority) < 0) priority = "Normal";
    let percent = Number(x.percent);
    if (!isFinite(percent)) percent = status === "Completed" ? 100 : 0;
    percent = Math.max(0, Math.min(100, Math.round(percent)));
    if (status === "Completed") percent = 100;
    return {
      id: String(x.id || ("tk-captured-" + i)),
      subject: subject,
      due: x.due ? Number(x.due) : null,
      priority: priority,
      status: status,
      percent: percent,
      completed: x.completed ? Number(x.completed) : (status === "Completed" ? Date.now() : null),
      notes: String(x.notes || ""),
      list: "Tasks"
    };
  }
  function loadTasks() {
    const raw = (MailStore.prefs && Array.isArray(MailStore.prefs.tasks)) ? MailStore.prefs.tasks : [];
    S.tasks = raw.map(normalizeTask).filter(Boolean);
  }
  function saveTasks() {
    if (!MailStore.prefs) return;
    MailStore.prefs.tasks = S.tasks.map((t) => ({
      id: t.id, subject: t.subject, due: t.due, priority: t.priority,
      status: t.status, percent: t.percent, completed: t.completed, notes: t.notes, list: t.list
    }));
  }
  function selectedTask() { return S.tasks.find((t) => t.id === S.selectedId) || null; }
  function isDone(t) { return t.status === "Completed" || !!t.completed; }
  function title() { return appName() + ": Tasks"; }

  /* ---------- toolbar ---------- */
  function renderToolbar() {
    const el = $("#tasks-toolbar");
    if (!el) return;
    const t = selectedTask();
    const done = t && isDone(t);
    const dis = t ? "" : " disabled";
    el.innerHTML =
      '<button type="button" class="tb-btn" data-task-act="edit" title="Edit the selected item"' + dis + '>Edit</button>' +
      '<button type="button" class="tb-btn" data-task-act="delete" title="Delete selected item(s)"' + dis + '>Delete</button>' +
      '<button type="button" class="tb-btn tb-btn--icon" data-task-act="move" title="Move selected item(s)" aria-label="Move selected item(s)" aria-haspopup="true"' + dis + '>' + (I.move || "") + '</button>' +
      '<button type="button" class="tb-btn tb-btn--icon" data-task-act="tag" title="Tag selected item(s)" aria-label="Tag selected item(s)" aria-haspopup="true"' + dis + '>' + (I.tag || "") + '</button>' +
      '<button type="button" class="tb-btn tb-btn--icon" data-task-act="print" title="Print selected item(s)" aria-label="Print selected item(s)"' + dis + '>' + (I.print || "") + '</button>' +
      '<button type="button" class="tb-btn" data-task-act="complete" title="Mark as Completed"' + dis + '>' + (done ? "Mark as Not Started" : "Mark as Completed") + '</button>' +
      '<span class="tb-spacer"></span>' +
      '<button type="button" class="tb-btn tb-btn--plain" data-task-act="view" title="Change view options" aria-haspopup="true">View<span data-icon="chevronDown"></span></button>' +
      '<button type="button" class="tb-btn tb-btn--icon" data-task-nav="prev" title="Previous page" aria-label="Previous page" disabled></button>' +
      '<button type="button" class="tb-btn tb-btn--icon" data-task-nav="next" title="Next page" aria-label="Next page" disabled></button>';
    el.querySelectorAll("[data-task-act]").forEach((b) => b.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const act = b.getAttribute("data-task-act");
      if (act === "edit") editSelected();
      else if (act === "delete") deleteSelected();
      else if (act === "complete") toggleSelected();
      else if (act === "move") UI.openMenu(b, [
        { header: "Move to Task List:" },
        { label: "Tasks", icon: "task", onClick: () => { if (selectedTask()) { selectedTask().list = "Tasks"; saveTasks(); renderAll(); UI.toast("Task moved to Tasks."); } } },
        "-",
        { label: "Trash", icon: "trash", onClick: () => deleteSelected() }
      ]);
      else if (act === "tag") UI.openMenu(b, [
        { header: "Tag Task:" },
        { label: "No tags available", disabled: true }
      ]);
      else if (act === "print") { try { window.print(); } catch (e) {} }
      else if (act === "view") openViewMenu(b);
    }));
  }
  function openViewMenu(btn) {
    UI.openMenu(btn, [
      { header: "Reading Pane" },
      { label: "At the right", checked: true, onClick: () => UI.toast("Reading pane is at the right.") },
      { label: "At the bottom", onClick: () => UI.toast("Reading pane layout is fixed in this snapshot.") },
      { label: "Off", onClick: () => UI.toast("Reading pane layout is fixed in this snapshot.") }
    ]);
  }

  /* ---------- sidebar + body ---------- */
  function renderMini() {
    const el = $("#tasks-mini");
    if (!el) return;
    const first = Number(pref("zimbraPrefCalendarFirstDayOfWeek", 0)) || 0;
    const start = startOfWeek(new Date(S.miniY, S.miniM, 1), first);
    const todayKey = dayKey(BASE_NOW);
    const selectedKey = S.dateKey || todayKey;
    let html = '<div class="cal-mini__head"><span>' + MONTHS[S.miniM] + " " + S.miniY + '</span><span class="cal-mini__nav">' +
      '<button type="button" data-task-mini-nav="-1" title="Previous month" aria-label="Previous month">&lsaquo;</button>' +
      '<button type="button" data-task-mini-nav="1" title="Next month" aria-label="Next month">&rsaquo;</button></span></div>' +
      '<div class="cal-mini__grid">';
    for (let i = 0; i < 7; i++) html += '<div class="cal-mini__dow">' + DOW[(first + i) % 7].slice(0, 1) + "</div>";
    for (let i = 0; i < 42; i++) {
      const d = addDays(start, i), k = dayKey(d);
      const cls = "cal-mini__day" + (d.getMonth() !== S.miniM ? " cal-mini__day--other" : "") +
        (k === todayKey ? " cal-mini__day--today" : "") + (k === selectedKey ? " cal-mini__day--selected" : "");
      html += '<button type="button" class="' + cls + '" data-task-mini-date="' + k + '">' + d.getDate() + "</button>";
    }
    el.innerHTML = html + "</div>";
  }
  function renderSidebar() {
    renderMini();
    const el = $("#task-lists");
    if (el) {
      const item = (id, label, icon) =>
        '<button type="button" class="folder' + (S.list === id ? " is-active" : "") + '" data-task-list="' + id + '" aria-current="' + (S.list === id ? "true" : "false") + '">' +
          '<span class="folder__icon">' + (icon || I.folder || "") + '</span>' +
          '<span class="folder__label">' + label + '</span></button>';
      el.innerHTML = item("Tasks", "Tasks", I.task || I.folder) + item("Trash", "Trash", I.trashCan || I.trash);
    }
    const caret = $("#new-task-caret");
    if (caret && !caret.__wired) {
      caret.__wired = true;
      caret.addEventListener("click", () => UI.openMenu(caret, [
        { header: "New:" },
        { label: "New Task", shortcut: "nk", onClick: () => openDialog(null) },
        { label: "New Appointment", shortcut: "na", onClick: () => { if (window.App) App.showApp("calendar"); if (window.CalendarApp) CalendarApp.newAppointment(); } }
      ]));
    }
  }
  function renderDetail(t) {
    if (!t) return "";
    const done = isDone(t);
    return '<div class="task-detail">' +
      '<div class="task-detail__subject">' + esc(t.subject) + '</div>' +
      '<div class="task-detail__row"><b>Due:</b> ' + esc(t.due ? dueLabel(t.due) : "None") + '</div>' +
      '<div class="task-detail__row"><b>Priority:</b> ' + esc(t.priority) + '</div>' +
      '<div class="task-detail__row"><b>Status:</b> ' + esc(t.status) + '</div>' +
      '<div class="task-detail__row"><b>% Complete:</b> ' + esc(String(done ? 100 : t.percent)) + '%</div>' +
      (t.notes ? '<div class="task-detail__notes">' + esc(t.notes) + '</div>' : "") +
      '</div>';
  }
  function renderBody() {
    const el = $("#tasks-body");
    if (!el) return;
    const allRows = S.list === "Trash" ? S.tasks.filter((t) => t.list === "Trash") : S.tasks.filter((t) => t.list !== "Trash");
    const rows = allRows.slice().sort((a, b) => {
      const ac = isDone(a) ? 1 : 0, bc = isDone(b) ? 1 : 0;
      if (ac !== bc) return ac - bc;
      if (a.due && b.due && a.due !== b.due) return a.due - b.due;
      if (a.due && !b.due) return -1;
      if (!a.due && b.due) return 1;
      return a.subject.localeCompare(b.subject);
    });
    let html = '<div class="tasks-list-pane">' +
      '<div class="tasks-header" role="row">Sorted by Date</div>' +
      '<div class="tasks-scroll" id="tasks-scroll">';
    if (!rows.length) {
      html += '<div class="tasks-add-row" role="button" tabindex="0" data-task-new>Click here to add a new Task</div>' +
        '<div class="tasks-empty">No results found.</div>';
    } else {
      rows.forEach((t) => {
        const done = isDone(t), pct = done ? 100 : t.percent;
        const selected = t.id === S.selectedId;
        const pClass = t.priority === "High" ? " task-row__priority--high" : (t.priority === "Low" ? " task-row__priority--low" : "");
        const pMark = t.priority === "High" ? "!" : (t.priority === "Low" ? "&darr;" : "");
        html += '<div class="task-row' + (done ? " task-row--done" : "") + (selected ? " Row-selected Row-focused" : "") + '" role="row" data-task-id="' + esc(t.id) + '" aria-selected="' + (selected ? "true" : "false") + '">' +
          '<div class="task-row__check" data-col="st"><button type="button" data-task-toggle="' + esc(t.id) + '" title="' + (done ? "Mark not started" : "Mark completed") + '" aria-label="' + (done ? "Mark not started" : "Mark completed") + '">' + (done ? I.check : "") + "</button></div>" +
          '<div class="' + pClass.trim() + '" title="Priority: ' + esc(t.priority) + '">' + pMark + "</div>" +
          '<div class="task-row__subject" title="' + esc(t.subject) + '">' + esc(t.subject) + "</div>" +
          '<div title="Due date">' + esc(dueLabel(t.due)) + "</div>" +
          '<div class="task-row__pct" title="' + pct + '% complete"><span class="task-row__pctbar"><span style="width:' + pct + '%"></span></span><span>' + pct + "%</span></div>" +
          '<div title="Status">' + esc(t.status) + "</div>" +
          '<div title="Completed">' + esc(done ? completedLabel(t.completed || Date.now()) : "") + "</div>" +
        "</div>";
      });
    }
    const selected = rows.find((t) => t.id === S.selectedId) || null;
    html += '</div></div><div class="tasks-reading-pane" id="tasks-reading-pane">' + renderDetail(selected) + "</div>";
    el.innerHTML = html;
    const addRow = $("[data-task-new]", el);
    if (addRow) {
      addRow.addEventListener("click", () => openDialog(null));
      addRow.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); openDialog(null); }
      });
    }
    $$("[data-task-id]", el).forEach((row) => {
      row.addEventListener("click", (ev) => {
        if (ev.target.closest("[data-task-toggle]")) return;
        S.selectedId = row.getAttribute("data-task-id");
        renderBody();
        renderToolbar();
      });
      row.addEventListener("dblclick", (ev) => {
        if (ev.target.closest("[data-task-toggle]")) return;
        S.selectedId = row.getAttribute("data-task-id");
        renderBody();
        renderToolbar();
        editSelected();
      });
    });
    $$("[data-task-toggle]", el).forEach((btn) => btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      toggleTask(btn.getAttribute("data-task-toggle"));
    }));
  }
  function syncSelection() {
    renderBody();
    renderToolbar();
  }
  function renderAll() {
    renderToolbar();
    renderSidebar();
    renderBody();
    if (window.App && App.setTitle) App.setTitle(title());
  }

  /* ---------- actions + dialog ---------- */
  function openDialog(task) {
    const editing = task || null;
    const wrap = UI.dialog({
      title: editing ? "Edit Task" : "New Task",
      body:
        '<div class="task-dialog-grid">' +
          '<label for="task-subj">Subject:</label><input id="task-subj" type="text" value="' + esc(editing ? editing.subject : "") + '" placeholder="Task subject">' +
          '<label for="task-due">Due Date:</label><input id="task-due" type="date" value="' + dueInput(editing ? editing.due : null) + '">' +
          '<label for="task-priority">Priority:</label><select id="task-priority">' +
            PRIORITIES.map((p) => '<option value="' + p + '"' + ((editing ? editing.priority : "Normal") === p ? " selected" : "") + ">" + p + "</option>").join("") +
          "</select>" +
          '<label for="task-status">Status:</label><select id="task-status">' +
            STATUSES.map((s) => '<option value="' + s + '"' + ((editing ? editing.status : "Not Started") === s ? " selected" : "") + ">" + s + "</option>").join("") +
          "</select>" +
          '<label for="task-pct">% Complete:</label><input id="task-pct" type="number" min="0" max="100" step="5" value="' + (editing ? editing.percent : 0) + '">' +
          '<label for="task-notes">Notes:</label><textarea id="task-notes" placeholder="Optional notes">' + esc(editing ? editing.notes : "") + "</textarea>" +
        "</div>",
      buttons: [
        { label: "Cancel" },
        { label: "Save", primary: true, onClick: (w) => {
          const subject = (w.querySelector("#task-subj").value || "").trim();
          if (!subject) { UI.toast("Enter a task subject."); return false; }
          const status = w.querySelector("#task-status").value;
          let priority = w.querySelector("#task-priority").value;
          if (PRIORITIES.indexOf(priority) < 0) priority = "Normal";
          let percent = Number(w.querySelector("#task-pct").value);
          if (!isFinite(percent)) percent = 0;
          percent = Math.max(0, Math.min(100, Math.round(percent)));
          let finalStatus = STATUSES.indexOf(status) >= 0 ? status : "Not Started";
          if (percent === 100) finalStatus = "Completed";
          if (finalStatus === "Completed") percent = 100;
          const done = finalStatus === "Completed";
          const due = parseDue(w.querySelector("#task-due").value);
          const obj = {
            id: editing ? editing.id : ("tk-" + Date.now().toString(36) + "-" + (++S.seq)),
            subject: subject, due: due, priority: priority, status: finalStatus,
            percent: percent,
            completed: done ? ((editing && editing.completed) || Date.now()) : null,
            notes: (w.querySelector("#task-notes").value || "").trim(),
            list: editing ? editing.list || "Tasks" : "Tasks"
          };
          if (editing) {
            const i = S.tasks.indexOf(editing);
            if (i >= 0) S.tasks[i] = obj;
          } else S.tasks.push(obj);
          S.selectedId = obj.id;
          S.list = "Tasks";
          saveTasks();
          renderAll();
          UI.toast(editing ? "Task updated." : "Task saved.");
        } }
      ]
    });
    const subj = wrap && wrap.querySelector("#task-subj");
    if (subj) subj.focus();
  }
  function editSelected() {
    const t = selectedTask();
    if (!t) { UI.toast("Select a task first."); return; }
    openDialog(t);
  }
  function toggleTask(id) {
    const t = S.tasks.find((x) => x.id === String(id));
    if (!t) return;
    if (isDone(t)) {
      t.status = "Not Started"; t.percent = 0; t.completed = null;
    } else {
      t.status = "Completed"; t.percent = 100; t.completed = Date.now();
    }
    saveTasks();
    renderAll();
    UI.toast(isDone(t) ? "Task marked complete." : "Task reopened.");
  }
  function toggleSelected() {
    const t = selectedTask();
    if (!t) { UI.toast("Select a task first."); return; }
    toggleTask(t.id);
  }
  function deleteSelected() {
    const t = selectedTask();
    if (!t) { UI.toast("Select a task first."); return; }
    const i = S.tasks.indexOf(t);
    if (i >= 0) S.tasks.splice(i, 1);
    S.selectedId = null;
    saveTasks();
    renderAll();
    UI.toast("Task deleted.");
  }
  function newTask() { openDialog(null); }
  function init() {
    if (S.initialized) return;
    S.initialized = true;
    loadTasks();
    const nb = $("#new-task-btn");
    if (nb) nb.addEventListener("click", () => openDialog(null));
    const list = $("#task-lists");
    if (list) list.addEventListener("click", (ev) => {
      const b = ev.target.closest("[data-task-list]");
      if (!b) return;
      S.list = b.getAttribute("data-task-list") || "Tasks";
      S.selectedId = null;
      renderAll();
    });
    const mini = $("#tasks-mini");
    if (mini) mini.addEventListener("click", (ev) => {
      const nav = ev.target.closest("[data-task-mini-nav]");
      if (nav) {
        const d = new Date(S.miniY, S.miniM + Number(nav.getAttribute("data-task-mini-nav")), 1);
        S.miniY = d.getFullYear(); S.miniM = d.getMonth();
        renderMini();
        return;
      }
      const day = ev.target.closest("[data-task-mini-date]");
      if (day) {
        S.dateKey = day.getAttribute("data-task-mini-date");
        const d = parseDay(S.dateKey);
        S.miniY = d.getFullYear(); S.miniM = d.getMonth();
        renderMini();
      }
    });
    renderAll();
  }
  function onShow() { renderAll(); }
  function refresh() { renderAll(); }

  return {
    init: init, title: title, onShow: onShow, refresh: refresh,
    newTask: newTask, openDialog: openDialog, state: S
  };
})();

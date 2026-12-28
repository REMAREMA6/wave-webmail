"use client";

import { sampleTasks } from "@/lib/sampleData";

import { useRef, useState } from "react";
import { useDoc } from "@/lib/api";
import { Menu, tagItems } from "../common/Menu";
import { Icon } from "@/lib/icons";
import { Modal } from "../common/Modal";
import { MiniCal } from "../calendar/CalendarView";
import { parseDay } from "@/lib/calendarLogic";
import {
  PRIORITIES, STATUSES, Task, TaskPriority, TaskStatus,
  completedLabel, dueInput, dueLabel, isDone, parseDue,
} from "@/lib/tasksLogic";

const BASE_NOW = new Date();

type DialogState = { task: Task | null } | null;

export function TasksView() {
  const [stored, setTasks] = useDoc<Task[]>("tasks", sampleTasks);
  const tasks = stored ?? [];
  const [tag, setTag] = useState("");
  const [sort, setSort] = useState<"date" | "priority" | "subject">("date");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [list, setList] = useState<"Tasks" | "Trash">("Tasks");
  const [miniY, setMiniY] = useState(BASE_NOW.getFullYear());
  const [miniM, setMiniM] = useState(BASE_NOW.getMonth());
  const [miniSel, setMiniSel] = useState(BASE_NOW);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const subjRef = useRef<HTMLInputElement>(null);

  const selected = tasks.find((t) => t.id === selectedId) || null;
  const rows = tasks
    .filter((t) => (list === "Trash" ? t.list === "Trash" : t.list !== "Trash") && (!tag || t.tags?.includes(tag)))
    .slice()
    .sort((a, b) => {
      if (sort === "subject") return a.subject.localeCompare(b.subject);
      if (sort === "priority") return PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority);
      const ac = isDone(a) ? 1 : 0, bc = isDone(b) ? 1 : 0;
      if (ac !== bc) return ac - bc;
      if (a.due && b.due && a.due !== b.due) return a.due - b.due;
      if (a.due && !b.due) return -1;
      if (!a.due && b.due) return 1;
      return a.subject.localeCompare(b.subject);
    });

  function openDialog(t: Task | null) { setDialog({ task: t }); }
  function editSelected() { if (selected) openDialog(selected); }
  const tags = [...new Set(tasks.flatMap((t) => t.tags ?? []))].sort();
  function change(patch: Partial<Task>) {
    if (!selected) return;
    setTasks((ts) => ts.map((t) => (t.id === selected.id ? { ...t, ...patch } : t)));
  }
  function toggleTag(name: string) {
    const mine = selected?.tags ?? [];
    change({ tags: mine.includes(name) ? mine.filter((t) => t !== name) : [...mine, name] });
  }
  function deleteSelected() {
    if (!selected) return;
    if (selected.list !== "Trash") change({ list: "Trash" });
    else if (window.confirm("Delete this task for good?")) setTasks((ts) => ts.filter((t) => t.id !== selected.id));
    else return;
    setSelectedId(null);
  }
  function toggleTask(id: string) {
    setTasks((ts) => ts.map((t) => {
      if (t.id !== id) return t;
      return isDone(t)
        ? { ...t, status: "Not Started" as TaskStatus, percent: 0, completed: null }
        : { ...t, status: "Completed" as TaskStatus, percent: 100, completed: Date.now() };
    }));
  }

  function saveDialog() {
    if (!dialog) return false;
    const form = document.getElementById("task-dialog-form") as HTMLFormElement;
    const subject = (form.querySelector<HTMLInputElement>("#task-subj")?.value || "").trim();
    if (!subject) { window.alert("Enter a task subject."); return false; }
    const due = parseDue(form.querySelector<HTMLInputElement>("#task-due")!.value);
    let priority = form.querySelector<HTMLSelectElement>("#task-priority")!.value as TaskPriority;
    if (!PRIORITIES.includes(priority)) priority = "Normal";
    let percent = Number(form.querySelector<HTMLInputElement>("#task-pct")!.value);
    if (!isFinite(percent)) percent = 0;
    percent = Math.max(0, Math.min(100, Math.round(percent)));
    const statusVal = form.querySelector<HTMLSelectElement>("#task-status")!.value as TaskStatus;
    let finalStatus: TaskStatus = STATUSES.includes(statusVal) ? statusVal : "Not Started";
    if (percent === 100) finalStatus = "Completed";
    if (finalStatus === "Completed") percent = 100;
    const done = finalStatus === "Completed";
    const notes = (form.querySelector<HTMLTextAreaElement>("#task-notes")?.value || "").trim();
    const editing = dialog.task;
    const obj: Task = {
      id: editing ? editing.id : "tk-" + Date.now().toString(36),
      subject, due, priority, status: finalStatus, percent,
      completed: done ? (editing?.completed || Date.now()) : null,
      notes, list: editing?.list || "Tasks", tags: editing?.tags,
    };
    setTasks((ts) => (editing ? ts.map((t) => (t.id === editing.id ? obj : t)) : [...ts, obj]));
    setSelectedId(obj.id);
    setList("Tasks");
    return true;
  }

  return (
    <section className="appview" data-app="tasks">
      <aside className="sidebar">
        <div className="newmsg-wrap">
          <button className="newmsg" disabled={!stored} onClick={() => openDialog(null)} title="Create a new task">New Task</button>
          <button className="newmsg__caret" title="New" aria-label="New item menu" aria-haspopup="true" onClick={() => setNewMenuOpen((v) => !v)}>▾</button>
        </div>
        <MiniCal
          y={miniY} m={miniM} selected={miniSel} today={BASE_NOW}
          onNavMonth={(dir) => { const d = new Date(miniY, miniM + dir, 1); setMiniY(d.getFullYear()); setMiniM(d.getMonth()); }}
          onPickDay={(k) => { const d = parseDay(k, miniSel); setMiniY(d.getFullYear()); setMiniM(d.getMonth()); setMiniSel(d); }}
        />
        <section className="side-group">
          <h2 className="side-group__title">Task Lists</h2>
          <div className="folder-list">
            <button type="button" className={"folder" + (list === "Tasks" ? " is-active" : "")} aria-current={list === "Tasks"} onClick={() => { setList("Tasks"); setSelectedId(null); }}>
              <span className="folder__icon"><Icon name="task" /></span>
              <span className="folder__label">Tasks</span>
            </button>
            <button type="button" className={"folder" + (list === "Trash" ? " is-active" : "")} aria-current={list === "Trash"} onClick={() => { setList("Trash"); setSelectedId(null); }}>
              <span className="folder__icon"><Icon name="trash" /></span>
              <span className="folder__label">Trash</span>
            </button>
          </div>
        </section>
        <section className="side-group">
          <h2 className="side-group__title">Tags</h2>
          <div className="folder-list">
            {tags.map((t) => (
              <button key={t} type="button" className="folder" aria-current={tag === t} onClick={() => setTag(tag === t ? "" : t)}>
                <span className="folder__icon"><Icon name="tag" /></span>
                <span className="folder__label">{t}</span>
              </button>
            ))}
            {!tags.length && <div className="tasks-empty">Tag a task to see it here.</div>}
          </div>
        </section>
      </aside>

      <main className="main">
        <div className="toolbar" role="toolbar" aria-label="Task actions">
          <button className="tb-btn" title="Edit the selected item" disabled={!selected} onClick={editSelected}>Edit</button>
          <button className="tb-btn" title="Delete selected item(s)" disabled={!selected} onClick={deleteSelected}>Delete</button>
          <Menu className="tb-btn tb-btn--icon" title="Move selected item" disabled={!selected} label={<Icon name="move" />}
            items={(["Tasks", "Trash"] as const).map((l) => ({ label: l, checked: selected?.list === l, onClick: () => change({ list: l }) }))} />
          <Menu className="tb-btn tb-btn--icon" title="Tag selected item" disabled={!selected} label={<Icon name="tag" />}
            items={tagItems(tags, selected?.tags ?? [], toggleTag)} />
          <button className="tb-btn tb-btn--icon" title="Print selected item(s)" disabled={!selected} onClick={() => window.print()}><Icon name="print" /></button>
          <button className="tb-btn" title="Mark as Completed" disabled={!selected} onClick={() => selected && toggleTask(selected.id)}>
            {selected && isDone(selected) ? "Mark as Not Started" : "Mark as Completed"}
          </button>
          <span className="tb-spacer" />
          <Menu className="tb-btn tb-btn--plain" title="Change view options" label={<>View<Icon name="chevronDown" /></>}
            items={([["date", "Sort by due date"], ["priority", "Sort by priority"], ["subject", "Sort by subject"]] as const)
              .map(([key, label]) => ({ label, checked: sort === key, onClick: () => setSort(key) }))} />
        </div>

        <div className="tasks-body">
          <div className="tasks-list-pane">
            <div className="tasks-header" role="row">Sorted by {sort === "date" ? "Date" : sort === "priority" ? "Priority" : "Subject"}</div>
            <div className="tasks-scroll">
              {rows.length === 0 ? (
                <>
                  <div className="tasks-add-row" role="button" tabIndex={0} onClick={() => openDialog(null)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDialog(null); } }}>
                    Click here to add a new Task
                  </div>
                  <div className="tasks-empty">No results found.</div>
                </>
              ) : (
                rows.map((t) => {
                  const done = isDone(t);
                  const pct = done ? 100 : t.percent;
                  const sel = t.id === selectedId;
                  const pClass = t.priority === "High" ? " task-row__priority--high" : t.priority === "Low" ? " task-row__priority--low" : "";
                  const pMark = t.priority === "High" ? "!" : t.priority === "Low" ? "\u2193" : "";
                  return (
                    <div key={t.id} className={"task-row" + (done ? " task-row--done" : "") + (sel ? " Row-selected Row-focused" : "")}
                      role="row" aria-selected={sel}
                      onClick={() => setSelectedId(t.id)}
                      onDoubleClick={() => { setSelectedId(t.id); openDialog(t); }}
                    >
                      <div className="task-row__check">
                        <button type="button" title={done ? "Mark not started" : "Mark completed"} aria-label={done ? "Mark not started" : "Mark completed"}
                          onClick={(e) => { e.stopPropagation(); toggleTask(t.id); }}>
                          {done && <Icon name="check" />}
                        </button>
                      </div>
                      <div className={pClass.trim()} title={"Priority: " + t.priority}>{pMark}</div>
                      <div className="task-row__subject" title={t.subject}>{t.subject}</div>
                      <div title="Due date">{dueLabel(t.due)}</div>
                      <div className="task-row__pct" title={pct + "% complete"}>
                        <span className="task-row__pctbar"><span style={{ width: pct + "%" }} /></span>
                        <span>{pct}%</span>
                      </div>
                      <div title="Status">{t.status}</div>
                      <div title="Completed">{done ? completedLabel(t.completed || Date.now()) : ""}</div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
          <div className="tasks-reading-pane">
            {selected && rows.some((r) => r.id === selected.id) && (
              <div className="task-detail">
                <div className="task-detail__subject">{selected.subject}</div>
                <div className="task-detail__row"><b>Due:</b> {selected.due ? dueLabel(selected.due) : "None"}</div>
                <div className="task-detail__row"><b>Priority:</b> {selected.priority}</div>
                <div className="task-detail__row"><b>Status:</b> {selected.status}</div>
                <div className="task-detail__row"><b>% Complete:</b> {isDone(selected) ? 100 : selected.percent}%</div>
                {selected.notes && <div className="task-detail__notes">{selected.notes}</div>}
              </div>
            )}
          </div>
        </div>
      </main>

      {newMenuOpen && (
        <div style={{ position: "fixed", inset: 0, zIndex: 70 }} onClick={() => setNewMenuOpen(false)}>
          <div className="menu" style={{ position: "absolute", top: 64, left: 8 }}>
            <div className="menu__header">New:</div>
            <button type="button" className="menu__item" onClick={() => openDialog(null)}>New Task</button>
          </div>
        </div>
      )}

      {dialog && (
        <Modal
          title={dialog.task ? "Edit Task" : "New Task"}
          onClose={() => setDialog(null)}
          initialFocusRef={subjRef}
          buttons={[{ label: "Cancel" }, { label: "Save", primary: true, onClick: saveDialog }]}
        >
          <form id="task-dialog-form" className="task-dialog-grid" onSubmit={(e) => e.preventDefault()}>
            <label htmlFor="task-subj">Subject:</label>
            <input ref={subjRef} id="task-subj" type="text" defaultValue={dialog.task?.subject || ""} placeholder="Task subject" />
            <label htmlFor="task-due">Due Date:</label>
            <input id="task-due" type="date" defaultValue={dueInput(dialog.task?.due ?? null)} />
            <label htmlFor="task-priority">Priority:</label>
            <select id="task-priority" defaultValue={dialog.task?.priority || "Normal"}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <label htmlFor="task-status">Status:</label>
            <select id="task-status" defaultValue={dialog.task?.status || "Not Started"}>
              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <label htmlFor="task-pct">% Complete:</label>
            <input id="task-pct" type="number" min={0} max={100} step={5} defaultValue={dialog.task?.percent ?? 0} />
            <label htmlFor="task-notes">Notes:</label>
            <textarea id="task-notes" placeholder="Optional notes" defaultValue={dialog.task?.notes || ""} />
          </form>
        </Modal>
      )}
    </section>
  );
}

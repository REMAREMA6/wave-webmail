// Ported from js/tasks.js. No tasks were ever captured upstream
// (data/prefs.js "tasks": []), so the list starts empty; tasks created here
// live only in this session, matching the reference's in-memory behavior.

export const STATUSES = ["Not Started", "In Progress", "Waiting on someone else", "Deferred", "Completed"] as const;
export const PRIORITIES = ["High", "Normal", "Low"] as const;
export type TaskStatus = (typeof STATUSES)[number];
export type TaskPriority = (typeof PRIORITIES)[number];

export type Task = {
  id: string;
  subject: string;
  due: number | null;
  priority: TaskPriority;
  status: TaskStatus;
  percent: number;
  completed: number | null;
  notes: string;
  list: "Tasks" | "Trash";
};

export function pad2(n: number) { return (n < 10 ? "0" : "") + n; }
export function dueInput(ms: number | null) {
  if (!ms) return "";
  const d = new Date(ms);
  return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
}
export function parseDue(s: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
}
export function dueLabel(ms: number | null) {
  if (!ms) return "";
  const d = new Date(ms);
  return pad2(d.getMonth() + 1) + "/" + pad2(d.getDate()) + "/" + String(d.getFullYear()).slice(-2);
}
export function completedLabel(ms: number) {
  const d = new Date(ms);
  return pad2(d.getMonth() + 1) + "/" + pad2(d.getDate()) + "/" + String(d.getFullYear()).slice(-2) + " " + (d.getHours() < 12 ? "AM" : "PM");
}
export function isDone(t: Task) { return t.status === "Completed" || !!t.completed; }

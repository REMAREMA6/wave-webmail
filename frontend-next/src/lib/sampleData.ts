/* Sample calendar entries and tasks, placed around today. */
import type { CalEvent } from "./calendarLogic";
import type { Task } from "./tasksLogic";

function at(days: number, hour = 0, minute = 0) {
  const d = new Date();
  d.setHours(hour, minute, 0, 0);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

function event(id: string, subject: string, day: number, hour: number, length: number, loc: string): CalEvent {
  return { id, subject, start: at(day, hour), end: at(day, hour + length), loc, notes: "", allDay: false };
}

export function sampleEvents(): CalEvent[] {
  return [
    event("e1", "Studio planning", -1, 9, 1, "Meeting room"),
    event("e2", "Call with Amelia Hart", 0, 11, 1, "Video call"),
    event("e3", "Design review", 1, 14, 2, "Studio"),
    event("e4", "Booking page walkthrough", 2, 10, 1, "Video call"),
    event("e5", "Project wrap-up", 5, 15, 1, "Studio"),
  ];
}

function task(id: string, subject: string, day: number, priority: Task["priority"], list: Task["list"] = "Tasks"): Task {
  return { id, subject, due: at(day), priority, status: "Not Started", percent: 0, completed: null, notes: "", list };
}

export function sampleTasks(): Task[] {
  return [
    task("t1", "Send homepage feedback to Priya", 1, "High"),
    task("t2", "Prepare January proposal", 3, "Normal"),
    task("t3", "Renew the studio domain", 12, "Low"),
    task("t4", "Old draft of the price list", -9, "Low", "Trash"),
  ];
}

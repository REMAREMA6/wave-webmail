// Date/formatting helpers ported from the reference's js/calendar.js so the
// behavior (week math, labels, grid math) matches exactly. No event data was
// ever captured upstream (data/prefs.js "calendar": []), so S.events always
// starts empty — appointments created here live only in this session, same
// as the reference (MailStore.prefs.calendar, never persisted server-side).

export const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
export type CalView = "day" | "workWeek" | "week" | "month" | "list";
export const VIEW_LABEL: Record<CalView, string> = {
  day: "Day", workWeek: "Work Week", week: "Week", month: "Month", list: "List",
};

export type CalEvent = {
  id: string;
  subject: string;
  start: number;
  end: number;
  loc: string;
  notes: string;
  allDay: boolean;
};

export function pad2(n: number) { return (n < 10 ? "0" : "") + n; }
export function dayKey(d: Date) { return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
export function parseDay(s: string | undefined, fallback: Date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
  if (!m) return new Date(fallback.getTime());
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}
export function addDays(d: Date, n: number) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + n);
  return x;
}
export function atMidnight(d: Date) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
export function startOfWeek(d: Date, firstDay: number) {
  const x = atMidnight(d);
  return addDays(x, -(((x.getDay() - firstDay) + 7) % 7));
}
export function workWeekDays(d: Date) {
  const x = atMidnight(d), dow = x.getDay();
  const monday = addDays(x, dow === 0 ? -6 : 1 - dow);
  return [0, 1, 2, 3, 4].map((n) => addDays(monday, n));
}
export function h12(h: number, m: number) {
  const ap = h >= 12 ? "PM" : "AM";
  const hh = h % 12 || 12;
  return hh + ":" + pad2(m) + " " + ap;
}
export function dateTimeLabel(ms: number) {
  const d = new Date(ms);
  return MONTHS[d.getMonth()].slice(0, 3) + " " + d.getDate() + ", " + h12(d.getHours(), d.getMinutes());
}
export function inputDate(ms: number) { const d = new Date(ms); return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
export function inputTime(ms: number) { const d = new Date(ms); return pad2(d.getHours()) + ":" + pad2(d.getMinutes()); }
export function readDate(dateStr: string, timeStr: string, fallback: Date) {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ""));
  const tm = /^(\d{1,2}):(\d{2})/.exec(String(timeStr || ""));
  if (!dm) return fallback;
  return new Date(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), tm ? Number(tm[1]) : 9, tm ? Number(tm[2]) : 0);
}
export function mdy(d: Date) { return (d.getMonth() + 1) + "/" + d.getDate(); }

export function visibleDays(view: CalView, date: Date): Date[] {
  if (view === "day") return [atMidnight(date)];
  if (view === "week") {
    const start = startOfWeek(date, 0);
    return [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(start, n));
  }
  return workWeekDays(date);
}
export function shortRange(view: CalView, date: Date) {
  if (view === "month") return MONTHS[date.getMonth()] + " " + date.getFullYear();
  if (view === "list") return "List";
  const days = visibleDays(view, date);
  const a = days[0], b = days[days.length - 1];
  if (view === "day") return mdy(a);
  return mdy(a) + " - " + mdy(b);
}
export function rangeTitle(view: CalView, date: Date) {
  if (view === "month") return MONTHS[date.getMonth()] + " " + date.getFullYear();
  if (view === "list") return "Appointments";
  const days = visibleDays(view, date);
  const a = days[0], b = days[days.length - 1];
  if (view === "day") return DOW[a.getDay()] + ", " + MONTHS[a.getMonth()] + " " + a.getDate() + ", " + a.getFullYear();
  if (a.getMonth() === b.getMonth()) return MONTHS[a.getMonth()] + " " + a.getDate() + " \u2013 " + b.getDate() + ", " + a.getFullYear();
  return MONTHS[a.getMonth()].slice(0, 3) + " " + a.getDate() + " \u2013 " + MONTHS[b.getMonth()].slice(0, 3) + " " + b.getDate() + ", " + a.getFullYear();
}
export function eventsOnDay(events: CalEvent[], day: Date) {
  const start = day.getTime(), end = addDays(day, 1).getTime();
  return events.filter((e) => e.start < end && e.end > start).sort((a, b) => a.start - b.start);
}

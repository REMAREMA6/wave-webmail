"use client";

import { sampleEvents } from "@/lib/sampleData";
import { useDoc } from "@/lib/api";
import { Menu, tagItems } from "../common/Menu";

import { useMemo, useRef, useState } from "react";
import { Icon } from "@/lib/icons";
import { Modal } from "../common/Modal";
import {
  CalEvent, CalView, DOW, MONTHS, VIEW_LABEL,
  addDays, atMidnight, dateTimeLabel, dayKey, eventsOnDay, h12, inputDate,
  inputTime, mdy, parseDay, rangeTitle, readDate, shortRange, startOfWeek,
  visibleDays, workWeekDays,
} from "@/lib/calendarLogic";

const BASE_NOW = new Date();
const START_HOUR = 1;
const END_HOUR = 24;
const PX_PER_HOUR = 38;

type DialogState = { event: CalEvent | null; dateKey?: string; hour?: number } | null;

export function CalendarView() {
  const [stored, setEvents] = useDoc<CalEvent[]>("events", sampleEvents);
  const events = stored ?? [];
  const [tag, setTag] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [date, setDate] = useState(() => atMidnight(BASE_NOW));
  const [view, setView] = useState<CalView>("workWeek");
  const [miniY, setMiniY] = useState(BASE_NOW.getFullYear());
  const [miniM, setMiniM] = useState(BASE_NOW.getMonth());
  const [showCalendar, setShowCalendar] = useState(true);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const subjRef = useRef<HTMLInputElement>(null);

  const selected = events.find((e) => e.id === selectedId) || null;
  const tags = [...new Set(events.flatMap((e) => e.tags ?? []))].sort();
  const visEvents = showCalendar ? events.filter((e) => !tag || e.tags?.includes(tag)) : [];
  function toggleTag(name: string) {
    if (!selected) return;
    const mine = selected.tags ?? [];
    const next = mine.includes(name) ? mine.filter((t) => t !== name) : [...mine, name];
    setEvents((evs) => evs.map((e) => (e.id === selected.id ? { ...e, tags: next } : e)));
  }

  function goto(d: Date) { setDate(atMidnight(d)); setMiniY(d.getFullYear()); setMiniM(d.getMonth()); }

  function shiftDate(dir: 1 | -1) {
    let next: Date;
    if (view === "month" || view === "list") next = new Date(date.getFullYear(), date.getMonth() + dir, 1);
    else if (view === "day") next = addDays(date, dir);
    else next = addDays(date, dir * 7);
    setSelectedId(null);
    goto(next);
  }
  function goToday() { setSelectedId(null); goto(new Date(BASE_NOW.getFullYear(), BASE_NOW.getMonth(), BASE_NOW.getDate())); }

  function openNew(opts?: { dateKey?: string; hour?: number }) { setDialog({ event: null, ...opts }); }
  function openEdit(ev: CalEvent) { setDialog({ event: ev }); }
  function editSelected() { if (!selected) return; openEdit(selected); }
  function deleteSelected() {
    if (!selected) return;
    setEvents((evs) => evs.filter((e) => e.id !== selected.id));
    setSelectedId(null);
  }
  function selectEvent(id: string) {
    const e = events.find((x) => x.id === id);
    if (!e) return;
    setSelectedId(e.id);
    goto(atMidnight(new Date(e.start)));
  }

  function saveDialog() {
    if (!dialog) return false;
    const form = document.getElementById("cal-dialog-form") as HTMLFormElement;
    const subject = (form.querySelector<HTMLInputElement>("#cal-subj")?.value || "").trim();
    if (!subject) { window.alert("Enter an appointment subject."); return false; }
    const startD = form.querySelector<HTMLInputElement>("#cal-start-d")!.value;
    const startT = form.querySelector<HTMLInputElement>("#cal-start-t")!.value;
    const endD = form.querySelector<HTMLInputElement>("#cal-end-d")!.value;
    const endT = form.querySelector<HTMLInputElement>("#cal-end-t")!.value;
    const allDay = form.querySelector<HTMLInputElement>("#cal-all")!.checked;
    const loc = (form.querySelector<HTMLInputElement>("#cal-loc")?.value || "").trim();
    const notes = (form.querySelector<HTMLTextAreaElement>("#cal-notes")?.value || "").trim();

    const editing = dialog.event;
    const fallbackStart = editing ? editing.start : defaultStart();
    const fallbackEnd = editing ? editing.end : fallbackStart + 60 * 60000;
    let s = readDate(startD, startT, new Date(fallbackStart)).getTime();
    let e = readDate(endD, endT, new Date(fallbackEnd)).getTime();
    if (allDay) {
      s = readDate(inputDate(s), "00:00", new Date(s)).getTime();
      e = readDate(inputDate(e), "23:59", new Date(e)).getTime();
    }
    if (e <= s) { window.alert("End time must be after the start time."); return false; }
    const obj: CalEvent = {
      id: editing ? editing.id : "ev-" + Date.now().toString(36),
      subject, start: s, end: e, loc, notes, allDay, tags: editing?.tags,
    };
    setEvents((evs) => {
      if (editing) return evs.map((x) => (x.id === editing.id ? obj : x));
      return [...evs, obj];
    });
    setSelectedId(obj.id);
    goto(atMidnight(new Date(obj.start)));
    return true;
  }

  function defaultStart() {
    const d = dialog?.dateKey ? parseDay(dialog.dateKey, date) : atMidnight(date);
    const hour = dialog?.hour === undefined ? 9 : dialog.hour;
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, 0).getTime();
  }

  const title = rangeTitle(view, date);

  return (
    <section className="appview" data-app="calendar">
      <aside className="sidebar cal-sidebar">
        <div className="newmsg-wrap">
          <button className="newmsg" disabled={!stored} onClick={() => openNew()} title="Create a new appointment">New Appointment</button>
          <button
            className="newmsg__caret"
            title="New"
            aria-label="New item menu"
            aria-haspopup="true"
            onClick={() => setNewMenuOpen((v) => !v)}
          >
            ▾
          </button>
        </div>
        <MiniCal
          y={miniY} m={miniM} selected={date} today={BASE_NOW}
          onNavMonth={(dir) => { const d = new Date(miniY, miniM + dir, 1); setMiniY(d.getFullYear()); setMiniM(d.getMonth()); }}
          onPickDay={(k) => { const d = parseDay(k, date); setSelectedId(null); goto(d); }}
        />
        <section className="side-group">
          <h2 className="side-group__title">Calendars</h2>
          <div className="folder-list">
            <div className="cal-list-row">
              <input type="checkbox" id="cal-toggle" checked={showCalendar} onChange={(e) => setShowCalendar(e.target.checked)} />
              <span className="cal-swatch" />
              <label htmlFor="cal-toggle">Calendar</label>
            </div>
          </div>
        </section>
        {tags.length > 0 && (
          <section className="side-group">
            <h2 className="side-group__title">Tags</h2>
            <div className="folder-list">
              {tags.map((t) => (
                <button key={t} type="button" className="folder" aria-current={tag === t} onClick={() => setTag(tag === t ? "" : t)}>
                  <span className="folder__icon"><Icon name="tag" /></span>
                  <span className="folder__label">{t}</span>
                </button>
              ))}
            </div>
          </section>
        )}
      </aside>

      <main className="main">
        <div className="toolbar" role="toolbar" aria-label="Calendar actions">
          <button className="tb-btn" title="Delete selected item(s)" disabled={!selected} onClick={deleteSelected}>
            <Icon name="trash" /> Delete
          </button>
          <button className="tb-btn" title="Edit the selected appointment" disabled={!selected} onClick={editSelected}>
            <Icon name="edit" /> Edit
          </button>
          <Menu className="tb-btn tb-btn--icon" title="Tag selected item" disabled={!selected} label={<Icon name="tag" />}
            items={tagItems(tags, selected?.tags ?? [], toggleTag)} />
          <button className="tb-btn tb-btn--icon" title="Print calendar" onClick={() => window.print()}>
            <Icon name="print" />
          </button>
          <button className="tb-btn tb-btn--plain" title="Show the calendar for today [y]" onClick={goToday}>Today</button>
          <span className="tb-spacer" />
          <div className="cal-nav">
            <button type="button" title="Previous" aria-label="Previous" onClick={() => shiftDate(-1)}>&lsaquo;</button>
            <span className="cal-toolbar-title">{shortRange(view, date)}</span>
            <button type="button" title="Next" aria-label="Next" onClick={() => shiftDate(1)}>&rsaquo;</button>
          </div>
          <span className="tb-spacer" />
          <div className="cal-views" role="group" aria-label="Calendar views">
            {(["day", "workWeek", "week", "month", "list"] as CalView[]).map((v) => (
              <button
                key={v}
                type="button"
                className={"tb-btn tb-btn--plain cal-view-btn" + (view === v ? " is-active" : "")}
                title={"Show " + VIEW_LABEL[v] + " view"}
                onClick={() => setView(v)}
              >
                {VIEW_LABEL[v]}
              </button>
            ))}
          </div>
        </div>

        <div className="cal-main">
          {view === "month" && (
            <MonthGrid date={date} events={visEvents} selectedId={selectedId}
              onSelectEvent={selectEvent} onEditEvent={(e) => { selectEvent(e.id); openEdit(e); }}
              onPickDay={(k) => { setSelectedId(null); goto(parseDay(k, date)); }}
              onNewAt={(k) => openNew({ dateKey: k, hour: 9 })} />
          )}
          {view === "list" && (
            <ListView events={visEvents} selectedId={selectedId} onSelect={selectEvent} onEdit={(e) => { selectEvent(e.id); openEdit(e); }} />
          )}
          {(view === "day" || view === "week" || view === "workWeek") && (
            <WeekGrid view={view} date={date} events={visEvents} selectedId={selectedId}
              onSelectEvent={selectEvent} onEditEvent={(e) => { selectEvent(e.id); openEdit(e); }}
              onPickDay={(k) => { setSelectedId(null); goto(parseDay(k, date)); }}
              onNewAt={(k, h) => openNew({ dateKey: k, hour: h })} />
          )}
        </div>
      </main>

      {newMenuOpen && (
        <div style={{ position: "fixed", inset: 0, zIndex: 70 }} onClick={() => setNewMenuOpen(false)}>
          <div className="menu" style={{ position: "absolute", top: 64, left: 8 }}>
            <div className="menu__header">New:</div>
            <button type="button" className="menu__item" onClick={() => openNew()}>New Appointment</button>
          </div>
        </div>
      )}

      {dialog && (
        <Modal
          title={dialog.event ? "Edit Appointment" : "New Appointment"}
          onClose={() => setDialog(null)}
          initialFocusRef={subjRef}
          buttons={[{ label: "Cancel" }, { label: "Save", primary: true, onClick: saveDialog }]}
        >
          <form id="cal-dialog-form" className="cal-dialog-grid" onSubmit={(e) => e.preventDefault()}>
            <label htmlFor="cal-subj">Subject:</label>
            <input ref={subjRef} id="cal-subj" type="text" defaultValue={dialog.event?.subject || ""} placeholder="Appointment subject" />
            <label htmlFor="cal-loc">Location:</label>
            <input id="cal-loc" type="text" defaultValue={dialog.event?.loc || ""} placeholder="Optional location" />
            <label htmlFor="cal-start-d">Start:</label>
            <div className="row2">
              <input id="cal-start-d" type="date" defaultValue={inputDate(dialog.event ? dialog.event.start : defaultStart())} />
              <input id="cal-start-t" type="time" defaultValue={inputTime(dialog.event ? dialog.event.start : defaultStart())} />
            </div>
            <label htmlFor="cal-end-d">End:</label>
            <div className="row2">
              <input id="cal-end-d" type="date" defaultValue={inputDate(dialog.event ? dialog.event.end : defaultStart() + 3600000)} />
              <input id="cal-end-t" type="time" defaultValue={inputTime(dialog.event ? dialog.event.end : defaultStart() + 3600000)} />
            </div>
            <label htmlFor="cal-all">All Day:</label>
            <div>
              <label className="pref-check">
                <input id="cal-all" type="checkbox" defaultChecked={!!dialog.event?.allDay} /> All day event
              </label>
            </div>
            <label htmlFor="cal-notes">Notes:</label>
            <textarea id="cal-notes" placeholder="Optional notes" defaultValue={dialog.event?.notes || ""} />
          </form>
        </Modal>
      )}
    </section>
  );
}

export function MiniCal({
  y, m, selected, today, onNavMonth, onPickDay,
}: { y: number; m: number; selected: Date; today: Date; onNavMonth: (dir: 1 | -1) => void; onPickDay: (k: string) => void }) {
  const start = startOfWeek(new Date(y, m, 1), 0);
  const todayKey = dayKey(today), selectedKey = dayKey(selected);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  return (
    <div className="cal-mini">
      <div className="cal-mini__head">
        <span>{MONTHS[m]} {y}</span>
        <span className="cal-mini__nav">
          <button type="button" title="Previous month" onClick={() => onNavMonth(-1)}>&lsaquo;</button>
          <button type="button" title="Next month" onClick={() => onNavMonth(1)}>&rsaquo;</button>
        </span>
      </div>
      <div className="cal-mini__grid">
        {DOW.map((d) => <div key={d} className="cal-mini__dow">{d.slice(0, 1)}</div>)}
        {cells.map((d) => {
          const k = dayKey(d);
          const cls = "cal-mini__day" +
            (d.getMonth() !== m ? " cal-mini__day--other" : "") +
            (k === todayKey ? " cal-mini__day--today" : "") +
            (k === selectedKey ? " cal-mini__day--selected" : "");
          return <button key={k} type="button" className={cls} onClick={() => onPickDay(k)}>{d.getDate()}</button>;
        })}
      </div>
    </div>
  );
}

function EventBtn({ e, selectedId, cls, onSelect, onEdit }: { e: CalEvent; selectedId: string | null; cls: string; onSelect: () => void; onEdit: () => void }) {
  return (
    <button
      type="button"
      className={cls}
      aria-selected={e.id === selectedId}
      title={e.subject + (e.loc ? " \u2014 " + e.loc : "")}
      onClick={(ev) => { ev.stopPropagation(); onSelect(); }}
      onDoubleClick={(ev) => { ev.stopPropagation(); onEdit(); }}
    >
      {e.subject}
    </button>
  );
}

function MonthGrid({
  date, events, selectedId, onSelectEvent, onEditEvent, onPickDay, onNewAt,
}: {
  date: Date; events: CalEvent[]; selectedId: string | null;
  onSelectEvent: (id: string) => void; onEditEvent: (e: CalEvent) => void;
  onPickDay: (k: string) => void; onNewAt: (k: string) => void;
}) {
  const start = startOfWeek(new Date(date.getFullYear(), date.getMonth(), 1), 0);
  const todayKey = dayKey(BASE_NOW);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  return (
    <div className="cal-scroll">
      <div className="cal-month">
        {DOW.map((d) => <div key={d} className="cal-month__dow">{d}</div>)}
        {cells.map((d) => {
          const k = dayKey(d);
          const cls = "cal-month__cell" + (d.getMonth() !== date.getMonth() ? " cal-month__cell--other" : "") + (k === todayKey ? " cal-month__cell--today" : "");
          const evs = eventsOnDay(events, d);
          return (
            <div key={k} className={cls} data-date={k} onClick={() => onPickDay(k)} onDoubleClick={() => onNewAt(k)}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="cal-month__num">{d.getDate()}</span>
                <button type="button" className="cal-mini__day" title="New appointment" style={{ width: 16, height: 16, lineHeight: "14px", fontSize: 12, color: "#777" }}
                  onClick={(ev) => { ev.stopPropagation(); onNewAt(k); }}>+</button>
              </div>
              {evs.map((e) => <EventBtn key={e.id} e={e} selectedId={selectedId} cls="cal-event" onSelect={() => onSelectEvent(e.id)} onEdit={() => onEditEvent(e)} />)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ListView({ events, selectedId, onSelect, onEdit }: { events: CalEvent[]; selectedId: string | null; onSelect: (id: string) => void; onEdit: (e: CalEvent) => void }) {
  const evs = events.slice().sort((a, b) => a.start - b.start);
  return (
    <div className="cal-scroll">
      {evs.length === 0 ? (
        <div className="cal-agenda">No appointments. Use <b>New Appointment</b> to add one for this session.</div>
      ) : (
        evs.map((e) => (
          <div key={e.id} className="cal-list-row" style={{ padding: "6px 4px", borderBottom: "1px solid #ececec", gap: 10 }}>
            <button
              type="button" className="cal-event" aria-selected={e.id === selectedId}
              style={{ borderLeftColor: "var(--brand)", display: "inline-block", width: "auto", maxWidth: 420 }}
              onClick={() => onSelect(e.id)} onDoubleClick={() => onEdit(e)}
            >
              {dateTimeLabel(e.start) + " \u2014 " + e.subject + (e.loc ? " @ " + e.loc : "")}
            </button>
          </div>
        ))
      )}
    </div>
  );
}

function WeekGrid({
  view, date, events, selectedId, onSelectEvent, onEditEvent, onPickDay, onNewAt,
}: {
  view: CalView; date: Date; events: CalEvent[]; selectedId: string | null;
  onSelectEvent: (id: string) => void; onEditEvent: (e: CalEvent) => void;
  onPickDay: (k: string) => void; onNewAt: (k: string, h: number) => void;
}) {
  const days = visibleDays(view, date);
  const hourCount = END_HOUR - START_HOUR;
  const todayKey = dayKey(BASE_NOW);
  return (
    <div className="cal-scroll">
      <div className="cal-week" style={{ ["--days" as string]: days.length }}>
        <div className="cal-week__head">
          <div />
          {days.map((d) => (
            <div key={dayKey(d)} className={dayKey(d) === todayKey ? "cal-week__today" : ""}>
              {DOW[d.getDay()]}, {MONTHS[d.getMonth()].slice(0, 3)} {d.getDate()}
            </div>
          ))}
        </div>
        <div className="cal-week__allday">
          <div className="cal-week__allday-label">All Day</div>
          {days.map((d) => {
            const evs = eventsOnDay(events, d).filter((e) => e.allDay || e.end - e.start >= 20 * 3600000);
            return (
              <div key={dayKey(d)} className="cal-week__allday-cell">
                {evs.map((e) => <EventBtn key={e.id} e={e} selectedId={selectedId} cls="cal-event" onSelect={() => onSelectEvent(e.id)} onEdit={() => onEditEvent(e)} />)}
              </div>
            );
          })}
        </div>
        <div className="cal-week__grid">
          <div className="cal-week__hours">
            {Array.from({ length: hourCount }, (_, i) => START_HOUR + i).map((h) => (
              <div key={h} className="cal-week__hour-label" style={{ height: PX_PER_HOUR }}>{h12(h, 0)}</div>
            ))}
          </div>
          {days.map((d) => {
            const k = dayKey(d), dayStart = d.getTime(), dayEnd = addDays(d, 1).getTime();
            const evs = eventsOnDay(events, d).filter((e) => !(e.allDay || e.end - e.start >= 20 * 3600000));
            return (
              <div key={k} className="cal-week__col" data-date={k} style={{ height: hourCount * PX_PER_HOUR }}
                onClick={() => onPickDay(k)}
                onDoubleClick={(ev) => {
                  const rect = (ev.currentTarget as HTMLDivElement).getBoundingClientRect();
                  const y = ev.clientY - rect.top;
                  const hour = Math.min(23, Math.max(1, START_HOUR + Math.floor(y / PX_PER_HOUR)));
                  onNewAt(k, hour);
                }}
              >
                {evs.map((e) => {
                  const sMs = Math.max(e.start, dayStart), eMs = Math.min(e.end, dayEnd);
                  const totalMin = (eMs - sMs) / 60000;
                  if (totalMin <= 0) return null;
                  const startMin = (sMs - dayStart) / 60000;
                  const top = Math.max(0, ((startMin - START_HOUR * 60) / 60) * PX_PER_HOUR);
                  const bottom = Math.min(hourCount * PX_PER_HOUR, (((startMin + totalMin) - START_HOUR * 60) / 60) * PX_PER_HOUR);
                  if (bottom <= 0 || top >= hourCount * PX_PER_HOUR) return null;
                  const h = Math.max(17, bottom - top);
                  const sd = new Date(sMs);
                  return (
                    <button
                      key={e.id} type="button" className="cal-week__event" aria-selected={e.id === selectedId}
                      style={{ top: top.toFixed(1) + "px", height: h.toFixed(1) + "px" }}
                      title={e.subject + " \u2014 " + dateTimeLabel(e.start)}
                      onClick={(ev) => { ev.stopPropagation(); onSelectEvent(e.id); }}
                      onDoubleClick={(ev) => { ev.stopPropagation(); onEditEvent(e); }}
                    >
                      {h12(sd.getHours(), sd.getMinutes())} {e.subject}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

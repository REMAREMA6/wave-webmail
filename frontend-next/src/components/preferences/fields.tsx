"use client";

// Small field helpers mirroring js/preferences.js's chk()/radios()/sel()/txt()/num()/r()/grp()
// string-builder functions, as React components bound to the working-prefs state.

import { ReactNode } from "react";

export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="pref-group">
      <div className="pref-group__title">{title}</div>
      {children}
    </div>
  );
}

export function Row({ label, top, children }: { label?: ReactNode; top?: boolean; children?: ReactNode }) {
  return (
    <div className={"pref-row" + (top ? " pref-row--top" : "")}>
      <div className="pref-row__label">{label}</div>
      <div className="pref-row__field">{children}</div>
    </div>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <div className="pref-note">{children}</div>;
}

export function Chk({
  checked, onChange, label,
}: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="pref-check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {label}
    </label>
  );
}

export function RadioGroup({
  name, value, onChange, options,
}: { name: string; value: string; onChange: (v: string) => void; options: [string, ReactNode][] }) {
  return (
    <div className="pref-radio-group">
      {options.map(([val, label]) => (
        <label className="pref-radio" key={val}>
          <input type="radio" name={name} value={val} checked={value === val} onChange={() => onChange(val)} /> {label}
        </label>
      ))}
    </div>
  );
}

export function Sel({
  value, onChange, options,
}: { value: string; onChange: (v: string) => void; options: [string, string][] }) {
  const opts = options.some(([v]) => v === value) ? options : ([[value, value]] as [string, string][]).concat(options);
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {opts.map(([val, label]) => <option key={val} value={val}>{label}</option>)}
    </select>
  );
}

export function Txt({
  value, onChange, placeholder, size,
}: { value: string; onChange: (v: string) => void; placeholder?: string; size?: number }) {
  return <input type="text" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} size={size} />;
}

export function Num({
  value, onChange, min, max, width,
}: { value: string | number; onChange: (v: string) => void; min?: number; max?: number; width?: number }) {
  return (
    <input type="number" value={value} onChange={(e) => onChange(e.target.value)} min={min} max={max}
      style={{ width: width ?? 70 }} />
  );
}

export function TextArea({
  value, onChange, rows, width, label,
}: { value: string; onChange: (v: string) => void; rows?: number; width?: number | string; label?: string }) {
  return (
    <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={rows ?? 4}
      style={{ width: width ?? "min(520px,100%)" }} aria-label={label} />
  );
}

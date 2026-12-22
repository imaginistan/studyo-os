"use client";

import { useEffect, useId, useState } from "react";

export const field = "w-full rounded-md border border-line bg-bg/60 px-2.5 py-1.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-ochre focus:outline-none";

export function Btn({ primary, className = "", ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return (
    <button
      type="button"
      {...p}
      className={`rounded-md px-3 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-40 ${primary ? "bg-accent text-accent-ink hover:opacity-90" : "border border-line bg-panel hover:bg-panel-raised"} ${className}`}
    />
  );
}

/** Sunucudan gelen değeri izler; yazarken gelen canlı güncelleme yarım metni silmez. Odaktan çıkınca kaydeder. */
function useDraft(value: string, onSave: (v: string) => unknown) {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);
  return {
    value: draft,
    onChange: (e: { target: { value: string } }) => {
      setEditing(true);
      setDraft(e.target.value);
    },
    onBlur: async () => {
      if (draft.trim() !== value.trim()) await onSave(draft);
      setEditing(false);
    },
  };
}

interface FieldProps {
  label: string;
  value: string;
  placeholder?: string;
  onSave: (v: string) => unknown;
}

export function Line({ label, value, placeholder, onSave, type = "text", ...rest }: FieldProps & { type?: string; min?: number; max?: number; step?: number }) {
  const id = useId();
  const draft = useDraft(value, onSave);
  return (
    <label htmlFor={id} className="block min-w-0 text-xs text-ink-muted">
      {label}
      <input id={id} type={type} placeholder={placeholder} className={`${field} mt-1`} {...rest} {...draft} />
    </label>
  );
}

export function Area({ label, value, placeholder, rows = 3, onSave }: FieldProps & { rows?: number }) {
  const id = useId();
  const draft = useDraft(value, onSave);
  return (
    <label htmlFor={id} className="block min-w-0 text-xs text-ink-muted">
      {label}
      <textarea id={id} rows={rows} placeholder={placeholder} className={`${field} mt-1 leading-relaxed`} {...draft} />
    </label>
  );
}

export function Pick({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <label className="block min-w-0 text-xs text-ink-muted">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className={`${field} mt-1`}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

export function Check({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-[var(--ui-accent)]" />
      {label}
    </label>
  );
}

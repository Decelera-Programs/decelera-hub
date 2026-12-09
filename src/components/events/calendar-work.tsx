"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { DayKey } from "@/lib/events";

export const DURATIONS = [15, 30, 45, 60, 90, 120, 180] as const;

export type NewTask = {
  label: string;
  projectId: string | null;
  day: DayKey;
  /** Minutos desde medianoche (hora de Madrid) o null = todo el día. */
  minutes: number | null;
  durationMin: number;
};

const fmtMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const parseMin = (s: string): number | null => {
  const m = /^(\d{2}):(\d{2})$/.exec(s);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
export const durLabel = (d: number) => (d < 60 ? `${d} min` : d % 60 === 0 ? `${d / 60} h` : `${Math.floor(d / 60)} h ${d % 60} min`);

const field =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5 text-sm text-[var(--text-primary)] outline-none transition-colors focus:border-[var(--brand-sea)]";

/** Alta rápida de una iniciativa desde el calendario: título, proyecto (opcional), día y, si quieres, hora. */
export function CreateTaskDialog({
  day,
  minutes,
  projects,
  error,
  saving,
  onCreate,
  onClose,
}: {
  day: DayKey;
  minutes: number | null;
  projects: { id: string; title: string }[];
  error: string | null;
  saving: boolean;
  onCreate: (t: NewTask) => void;
  onClose: () => void;
}) {
  const [label, setLabel] = useState("");
  const [projectId, setProjectId] = useState("");
  const [date, setDate] = useState(day);
  const [time, setTime] = useState(minutes == null ? "" : fmtMin(minutes));
  const [dur, setDur] = useState<number>(60);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = () => {
    if (!label.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    onCreate({ label: label.trim(), projectId: projectId || null, day: date, minutes: parseMin(time), durationMin: dur });
  };

  return createPortal(
    <div className="modal-backdrop fixed inset-0 z-[200] grid place-items-center p-4" onClick={onClose}>
      <form
        className="modal-panel flex w-full max-w-md flex-col gap-4 p-6"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <h3 className="text-lg font-semibold text-[var(--text-primary)]">Nueva iniciativa</h3>
        <input ref={input} className={field} placeholder="¿Qué hay que hacer?" value={label} maxLength={200} onChange={(e) => setLabel(e.target.value)} />
        <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--text-muted)]">
          Proyecto
          <select className={field} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">— Sin proyecto —</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-3 gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--text-muted)]">
            Día
            <input type="date" className={field} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--text-muted)]">
            Hora (opcional)
            <input type="time" step={900} className={field} value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--text-muted)]">
            Duración
            <select className={field} value={dur} disabled={!time} onChange={(e) => setDur(Number(e.target.value))}>
              {DURATIONS.map((d) => (
                <option key={d} value={d}>
                  {durLabel(d)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="text-xs text-[var(--text-muted)]">Sin hora aparece como «todo el día». La iniciativa queda a tu nombre.</p>
        {error && <p className="text-xs font-semibold text-[var(--status-critical)]">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-full px-4 py-1.5 text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--row-hover)]">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving || !label.trim()}
            className="rounded-full bg-[var(--brand-sea)] px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {saving ? "Creando…" : "Crear"}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

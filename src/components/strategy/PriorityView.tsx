"use client";

/**
 * Vista "Por prioridad" de /estrategia (Carlos 2026-12-16, proyecto "[Brain] Estrategia y OKR").
 * Responde a "¿qué estamos haciendo para cada prioridad y va bien?": una columna por objetivo (prioridad
 * estratégica) con sus proyectos en curso, los KR que no tienen ningún proyecto en curso detrás y, abajo, los
 * proyectos en curso que aún no cuelgan de ninguna prioridad. Solo lectura: no cambia OKR ni proyectos.
 */
import { useMemo } from "react";
import { HEALTH_COLOR, HEALTH_LABEL } from "@/lib/projects";
import { flattenTree, type OkrNode, type OkrProject } from "@/lib/okr";
import { ProgressBar } from "./okr-ui";

const COLUMN_ORDER = ["now", "next", "later"];

function fmtDay(iso: string): string {
  return new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "UTC" })
    .format(new Date(`${iso}T00:00:00Z`))
    .replace(".", "");
}

function initials(name: string | null): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase();
}

type Gap = { id: string; code: string; title: string; extra: number };

/** KR / SKR sin ningún proyecto en curso detrás. Un KR vacío arrastra a sus SKR (se cuentan, no se listan). */
function gapsOf(objective: OkrNode): { list: Gap[]; count: number } {
  const list: Gap[] = [];
  let count = 0;
  const hasActive = (n: OkrNode) => n.projects.some((p) => p.active);
  for (const kr of objective.children) {
    if (!hasActive(kr)) {
      list.push({ id: kr.item.id, code: kr.item.code, title: kr.item.title, extra: kr.children.length });
      count += 1 + flattenTree(kr.children).length;
      continue;
    }
    for (const skr of flattenTree(kr.children)) {
      if (!hasActive(skr)) {
        list.push({ id: skr.item.id, code: skr.item.code, title: skr.item.title, extra: 0 });
        count += 1;
      }
    }
  }
  return { list, count };
}

export function PriorityView({
  tree,
  projects,
  accents,
  todayIso,
  onOpenOkr,
  onOpenProject,
}: {
  tree: OkrNode[];
  projects: OkrProject[];
  accents: string[];
  todayIso: string;
  onOpenOkr: (id: string) => void;
  /** Abre la ficha del proyecto aquí mismo (Carlos 2026-12-17). */
  onOpenProject: (id: string) => void;
}) {
  const all = useMemo(() => flattenTree(tree), [tree]);
  const codeOf = useMemo(() => new Map(all.map((n) => [n.item.id, n.item.code])), [all]);
  // Objetivo raíz de cada nodo, para sugerir prioridad a proyectos que ya mueven un KR.
  const rootOf = useMemo(() => {
    const m = new Map<string, OkrNode>();
    for (const o of tree) for (const n of flattenTree([o])) m.set(n.item.id, o);
    return m;
  }, [tree]);

  const active = projects.filter((p) => p.active);
  const byPriority = (id: string) =>
    active
      .filter((p) => p.priorityId === id)
      .sort((a, b) => {
        const ca = COLUMN_ORDER.indexOf((a.columnLabel ?? "").toLowerCase());
        const cb = COLUMN_ORDER.indexOf((b.columnLabel ?? "").toLowerCase());
        return (ca < 0 ? 9 : ca) - (cb < 0 ? 9 : cb);
      });
  const loose = active.filter((p) => !p.priorityId || !rootOf.has(p.priorityId));

  const columns = tree.map((o) => ({ node: o, projects: byPriority(o.item.id), gaps: gapsOf(o) }));
  const withPriority = columns.reduce((n, c) => n + c.projects.length, 0);
  const emptyPriorities = columns.filter((c) => c.projects.length === 0).length;
  const gapTotal = columns.reduce((n, c) => n + c.gaps.count, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-[var(--text-secondary)]">
        <span>
          <strong className="tabular-nums text-[var(--text-primary)]">{withPriority}</strong> proyectos en curso con prioridad
        </span>
        {emptyPriorities > 0 && (
          <span>
            <strong className="tabular-nums" style={{ color: "var(--status-critical)" }}>{emptyPriorities}</strong>{" "}
            {emptyPriorities === 1 ? "prioridad sin ningún proyecto" : "prioridades sin ningún proyecto"}
          </span>
        )}
        <span>
          <strong className="tabular-nums" style={{ color: "var(--status-warning)" }}>{gapTotal}</strong> KR sin proyecto en curso detrás
        </span>
        <span>
          <strong className="tabular-nums text-[var(--text-primary)]">{loose.length}</strong> proyectos en curso sin prioridad
        </span>
      </div>

      <div className="grid items-start gap-4 md:grid-cols-3">
        {columns.map(({ node, projects: list, gaps }, i) => {
          const accent = accents[i % accents.length];
          const descendants = flattenTree(node.children);
          const measured = descendants.filter((n) => n.valueQuarter != null).length;
          return (
            <section
              key={node.item.id}
              aria-label={`Prioridad ${node.item.code}`}
              className="flex flex-col gap-3 rounded-2xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--surface-1)_60%,transparent)] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onOpenOkr(node.item.id)}
                  className="rounded-md px-2 py-0.5 text-[11px] font-bold"
                  style={{ background: `color-mix(in srgb, ${accent} 22%, transparent)`, color: "var(--text-primary)" }}
                >
                  Prioridad {node.item.code}
                </button>
                {node.item.owner && <span className="text-xs text-[var(--text-secondary)]">{node.item.owner}</span>}
              </div>
              <h2 className="text-[15px] font-semibold leading-snug text-[var(--text-primary)]">{node.item.title}</h2>
              <div className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                <span className="flex-1">
                  <ProgressBar progress={node.progress} expected={node.expected} status={node.status} missed={node.missed} height={5} />
                </span>
                <span className="shrink-0">
                  {list.length} {list.length === 1 ? "proyecto" : "proyectos"} · {measured} de {descendants.length} KR medidos
                </span>
              </div>

              {list.length === 0 ? (
                <div
                  className="rounded-xl border border-dashed px-3 py-4 text-center"
                  style={{ borderColor: "var(--status-critical)", background: "color-mix(in srgb, var(--status-critical) 5%, transparent)" }}
                >
                  <p className="text-[13px] font-semibold" style={{ color: "var(--status-critical)" }}>
                    Ningún proyecto empuja esta prioridad
                  </p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {list.map((p) => (
                    <li key={p.id}>
                      <ProjectCard project={p} todayIso={todayIso} codeOf={codeOf} onOpen={onOpenProject} />
                    </li>
                  ))}
                </ul>
              )}

              {gaps.count > 0 && (
                <div className="border-t border-dashed border-[var(--border)] pt-3">
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--status-warning)" }}>
                    Sin proyecto en curso detrás · {gaps.count}
                  </p>
                  <ul className="space-y-0.5">
                    {gaps.list.map((g) => (
                      <li key={g.id}>
                        <button
                          type="button"
                          onClick={() => onOpenOkr(g.id)}
                          className="w-full rounded-md px-1 py-0.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--row-hover)]"
                        >
                          <strong className="tabular-nums">{g.code}</strong> {g.title}
                          {g.extra > 0 && <span className="text-[var(--text-muted)]"> · y sus {g.extra} SKR</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          );
        })}
      </div>

      {loose.length > 0 && (
        <section className="card space-y-2.5 p-4">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Proyectos en curso sin prioridad · {loose.length}</h2>
          <div className="flex flex-wrap gap-2">
            {loose.map((p) => {
              const roots = [...new Set(p.okrIds.map((id) => rootOf.get(id)?.item.code).filter(Boolean))];
              const moves = p.okrIds.map((id) => codeOf.get(id)).filter(Boolean);
              return (
                <button
                  type="button"
                  key={p.id}
                  onClick={() => onOpenProject(p.id)}
                  className="rounded-full border px-3 py-1.5 text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--row-hover)]"
                  style={{ borderColor: roots.length ? "var(--status-warning)" : "var(--border)" }}
                >
                  {p.title}
                  {roots.length > 0 && (
                    <span className="text-[var(--text-secondary)]">
                      {" "}
                      · mueve {moves.slice(0, 2).join(", ")} → ¿Prioridad {roots.join(" / ")}?
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

function ProjectCard({
  project: p,
  todayIso,
  codeOf,
  onOpen,
}: {
  project: OkrProject;
  todayIso: string;
  codeOf: Map<string, string>;
  onOpen: (id: string) => void;
}) {
  const late = p.endDate != null && p.endDate < todayIso;
  const empty = p.tasksTotal === 0 && !p.endDate;
  const codes = p.okrIds.map((id) => codeOf.get(id)).filter((c): c is string => !!c).sort();
  const ratio = p.tasksTotal ? p.tasksDone / p.tasksTotal : 0;

  let statusColor = HEALTH_COLOR[p.health];
  let statusText = [HEALTH_LABEL[p.health], p.columnLabel, p.endDate && `fin ${fmtDay(p.endDate)}`].filter(Boolean).join(" · ");
  if (late) {
    statusColor = "var(--status-critical)";
    statusText = `Fecha pasada (${fmtDay(p.endDate!)})${p.columnLabel ? ` · ${p.columnLabel}` : ""}`;
  } else if (empty) {
    statusColor = "var(--status-warning)";
    statusText = `Sin tareas ni fecha${p.columnLabel ? ` · ${p.columnLabel}` : ""}`;
  }

  return (
    <button
      type="button"
      onClick={() => onOpen(p.id)}
      className="card flex flex-col gap-2 p-3 text-left transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[13px] font-semibold leading-snug text-[var(--text-primary)]">{p.title}</span>
        <span
          aria-label={p.ownerName ?? "Sin responsable"}
          title={p.ownerName ?? "Sin responsable"}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--text-primary)] text-[9px] font-bold text-[var(--surface-1)]"
        >
          {initials(p.ownerName)}
        </span>
      </div>
      <span className="flex items-center gap-1.5 text-[11px]" style={{ color: late || empty ? statusColor : "var(--text-secondary)" }}>
        <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: statusColor }} />
        {statusText}
      </span>
      {p.tasksTotal > 0 && (
        <span className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
          <span className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: "color-mix(in srgb, var(--text-muted) 18%, transparent)" }}>
            <span className="block h-full rounded-full bg-[var(--brand-sea)]" style={{ width: `${Math.round(ratio * 100)}%` }} />
          </span>
          <span className="tabular-nums">
            {p.tasksDone}/{p.tasksTotal} tareas
          </span>
        </span>
      )}
      {codes.length > 0 ? (
        <span className="flex flex-wrap gap-1">
          {codes.slice(0, 6).map((c) => (
            <span key={c} className="rounded-md bg-[color-mix(in_srgb,var(--brand-sea)_9%,transparent)] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--text-primary)]">
              {c}
            </span>
          ))}
          {codes.length > 6 && <span className="px-1 text-[10px] text-[var(--text-muted)]">+{codes.length - 6}</span>}
        </span>
      ) : (
        <span className="text-[11px] text-[var(--text-muted)]">Sin KR enlazado</span>
      )}
    </button>
  );
}

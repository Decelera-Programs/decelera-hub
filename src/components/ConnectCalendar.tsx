import { connectCalendar } from "@/app/calendario/actions";
import type { CalendarStatus } from "@/lib/events";

/**
 * Aviso para conectar el Google Calendar propio (solo lectura) o explicar un fallo al leerlo (2026-12-15). Se usa
 * en /calendario y en Proyectos → Semana. No se muestra si la función está apagada o ya está conectado y va bien.
 */
export function ConnectCalendar({
  status,
  redirectTo,
}: {
  status: CalendarStatus;
  redirectTo: string;
}) {
  if (!status.enabled) return null;
  if (status.connected) {
    if (!status.error) return null;
    return (
      <p className="text-xs text-[var(--status-warning)]">
        {status.error}. Tus reuniones no se ven ahora mismo.
      </p>
    );
  }
  return (
    <form
      action={connectCalendar}
      className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]"
    >
      <input type="hidden" name="redirectTo" value={redirectTo} />
      <span>
        Conecta tu Google Calendar para ver aquí tus reuniones (solo lectura).
      </span>
      <button
        type="submit"
        className="rounded-full border border-[var(--border)] px-3 py-1 font-semibold text-[var(--text-primary)] hover:border-[var(--brand-water)]"
      >
        Conectar mi calendario
      </button>
    </form>
  );
}

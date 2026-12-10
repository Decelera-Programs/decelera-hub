/* eslint-disable @next/next/no-img-element */
import { CustomerJourneyButton } from "./CustomerJourneyButton";

// Sin enlace a "Canal Maru": la Maru antigua se retiró del Hub (Carlos, 2026-12-10).
export function Header() {
  return (
    <header className="aurora-light hub-reveal flex flex-wrap items-start justify-between gap-4 rounded-[24px] px-5 py-5 sm:px-8 sm:py-6">
      <div className="flex flex-wrap items-start gap-4">
        <img src="/decelera-mark.svg" alt="Decelera" className="mt-1 h-10 w-10 shrink-0" />
        <div>
          <h1 className="page-title text-3xl tracking-tight text-[var(--text-primary)] sm:text-4xl">
            Opencall México 2026
          </h1>
          <p className="max-w-2xl text-sm text-[var(--text-secondary)]">
            Seguimiento del deal flow de Attio (stages <em>Mexico 2026</em> y{" "}
            <em>Leads Mexico 2026</em>): cuántas startups entran por cada canal y hasta dónde
            avanzan en el funnel.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <CustomerJourneyButton />
      </div>
    </header>
  );
}

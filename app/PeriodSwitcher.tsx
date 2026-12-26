"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

// Il periodo scelto è condiviso da Home, Movimenti, Report ed Esporta: prima
// ogni pagina ripartiva dal periodo corrente, quindi guardando novembre in
// Home e aprendo Movimenti si tornava a dicembre senza accorgersene.
// sessionStorage (non localStorage): riaprendo l'app il giorno dopo si
// riparte da "oggi", che è quasi sempre quello che si vuole.
const STORAGE_KEY = "pmm:periodReference";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function readSnapshot() {
  return sessionStorage.getItem(STORAGE_KEY);
}
function readServerSnapshot() {
  return null;
}

// undefined => periodo corrente (stessa convenzione di prima in ogni pagina:
// il server sceglie "oggi").
export function useSharedReferenceDate(): [Date | undefined, (date: Date | undefined) => void] {
  const stored = useSyncExternalStore(subscribe, readSnapshot, readServerSnapshot);
  const referenceDate = useMemo(() => (stored ? new Date(stored) : undefined), [stored]);
  const setReferenceDate = useCallback((date: Date | undefined) => {
    if (date) sessionStorage.setItem(STORAGE_KEY, date.toISOString());
    else sessionStorage.removeItem(STORAGE_KEY);
    listeners.forEach((listener) => listener());
  }, []);
  return [referenceDate, setReferenceDate];
}

// timeZone UTC: i confini di periodo sono mezzanotte UTC — vedi il commento
// sul formatter in DashboardClient.tsx.
const dayMonth = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", timeZone: "UTC" });
const year = new Intl.DateTimeFormat("it-IT", { year: "numeric", timeZone: "UTC" });

export function formatPeriodRange(start: Date, end: Date) {
  return `${dayMonth.format(start)} – ${dayMonth.format(end)} ${year.format(end)}`;
}

// Unico selettore di periodo dell'app, identico su ogni pagina.
export function PeriodSwitcher({
  start,
  end,
  isCurrent,
  onPrevious,
  onNext,
  onToday,
  label,
}: {
  start: Date;
  end: Date;
  isCurrent: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onToday: () => void;
  // Per il Report a più mesi: l'intervallo mostrato non è un singolo periodo.
  label?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <Button variant="outline" size="icon" className="shrink-0" onClick={onPrevious} aria-label="Periodo precedente">
        <ChevronLeft className="size-5" />
      </Button>
      <div className="flex min-w-0 flex-col items-center gap-0.5 text-center" aria-live="polite">
        <p className="text-base font-semibold text-ink-950 tabular-nums dark:text-ink-50">
          {label ?? formatPeriodRange(start, end)}
        </p>
        {isCurrent ? (
          <p className="text-xs text-ink-600 dark:text-ink-400">Periodo in corso</p>
        ) : (
          <button
            type="button"
            onClick={onToday}
            className="rounded-md px-2 py-1 text-xs font-medium text-teal-600 underline-offset-2 hover:underline dark:text-teal-400"
          >
            Torna al periodo in corso
          </button>
        )}
      </div>
      <Button variant="outline" size="icon" className="shrink-0" onClick={onNext} aria-label="Periodo successivo">
        <ChevronRight className="size-5" />
      </Button>
    </div>
  );
}

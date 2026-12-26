"use client";

import { Download } from "lucide-react";
import { Card } from "@/components/ui/card";
import { getCurrentFinancialPeriod, shiftPeriods } from "@/lib/domain/period";
import { PeriodSwitcher, useSharedReferenceDate } from "../PeriodSwitcher";

// Prima il file di riscontro (quello che serve per controllare conti, carta
// e PayPal), poi i tagli più specifici. dataset combacia col segmento di
// rotta di app/api/export/[dataset].
const EXPORTS = [
  {
    dataset: "tutto",
    label: "Tutto insieme",
    description:
      "Per controllare conto, carta e PayPal: tutto ciò che hai inserito nel periodo, una riga per cosa. Spese alla data d’acquisto (se a rate, con totale e rata), rate di acquisti precedenti, entrate.",
  },
  {
    dataset: "cassa",
    label: "Movimenti di cassa",
    description:
      "I soldi usciti ed entrati davvero sui conti, per data del movimento: comprende l’addebito mensile della carta e le rate pagate nel periodo.",
  },
  {
    dataset: "spese",
    label: "Tutte le spese",
    description: "Ogni spesa del periodo con il suo importo intero, dentro e fuori dal Budget.",
  },
  {
    dataset: "budget",
    label: "Spese nel Budget",
    description:
      "Solo ciò che conta nel Budget: una spesa a rate compare per la rata del periodo, una spesa spalmata per la sua quota.",
  },
  {
    dataset: "ricorrenti",
    label: "Solo spese ricorrenti",
    description: "Le spese marcate “Spesa ricorrente”, con le stesse colonne di “Tutte le spese”.",
  },
] as const;

export function ExportClient() {
  // Stessa convenzione di navigazione periodo del resto dell'app: undefined =>
  // periodo corrente. Il periodo si calcola qui con le funzioni pure di
  // lib/domain/period.ts (nessuna query serve per disegnare questa pagina) e
  // viaggia verso il route handler come una data qualunque al suo interno.
  const [referenceDate, setReferenceDate] = useSharedReferenceDate();
  const period = getCurrentFinancialPeriod(referenceDate);
  const isCurrentPeriod = period.key === getCurrentFinancialPeriod().key;
  const query = `?p=${period.start.toISOString()}`;

  return (
    <div className="flex w-full max-w-2xl flex-col gap-6">
      <PeriodSwitcher
        start={period.start}
        end={period.end}
        isCurrent={isCurrentPeriod}
        onPrevious={() => setReferenceDate(shiftPeriods(period, -1).start)}
        onNext={() => setReferenceDate(shiftPeriods(period, 1).start)}
        onToday={() => setReferenceDate(undefined)}
      />

      <div className="flex flex-col gap-3">
        {EXPORTS.map((item) => (
          <Card key={item.dataset} className="flex flex-col gap-3 p-4">
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-ink-950 dark:text-ink-50">{item.label}</span>
              <span className="text-xs text-ink-600 dark:text-ink-400">{item.description}</span>
            </div>
            {/* Un <a download> e non un fetch + Blob: la richiesta porta con
                sé i cookie di sessione da sola, e il nome del file arriva dal
                Content-Disposition del server invece di essere ricostruito
                qui. reloadDocument non serve: non è un Link di Next. */}
            <a
              href={`/api/export/${item.dataset}${query}`}
              download
              className="inline-flex h-11 w-fit items-center gap-2 rounded-lg border border-ink-300 px-4 text-sm sm:h-9 font-medium text-ink-800 hover:bg-ink-100 dark:border-ink-700 dark:text-ink-100 dark:hover:bg-ink-800"
            >
              <Download className="size-4 text-teal-600 dark:text-teal-400" />
              Scarica CSV
            </a>
          </Card>
        ))}
      </div>

      <p className="text-xs text-ink-600 dark:text-ink-400">
        File CSV per Excel in italiano (punto e virgola, virgola decimale, accenti corretti): si aprono
        con un doppio clic. Le ricorrenze non ancora confermate non sono incluse in nessun file: sono promemoria, non
        spese.
      </p>
    </div>
  );
}

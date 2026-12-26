"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc/client";
import { shiftPeriods, type FinancialPeriod } from "@/lib/domain/period";
import { groupByCalendarDay } from "@/lib/domain/dateGroups";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { NewExpenseDialog } from "./NewExpenseDialog";
import { NewIncomeDialog } from "./NewIncomeDialog";
import { NewTransferDialog } from "./NewTransferDialog";
import { EditExpenseDialog, type EditableExpense } from "./EditExpenseDialog";
import { CollapsibleSection, IconChip } from "./listParts";
import { PeriodSwitcher, useSharedReferenceDate } from "./PeriodSwitcher";

// timeZone: "UTC" — ogni data che l'app salva è mezzanotte UTC del giorno di
// calendario scelto (un <input type="date"> "YYYY-MM-DD" è sempre parsato
// come UTC). Senza forzarlo qui, il browser la reinterpreta nel proprio
// fuso: 23:59:59.999 UTC (fine periodo) + 2h (CEST) diventa il giorno dopo —
// il bug per cui il periodo sembrava finire il 27 invece del 26.
const dateFormatter = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", timeZone: "UTC" });
const currencyFormatter = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });

function formatAmount(value: unknown) {
  return currencyFormatter.format(Number(value));
}

type BudgetLineItem = {
  id: string;
  expenseId: string;
  date: Date | string;
  description: string;
  categoryIcon: string | null;
  categoryName: string;
  accountName: string | null;
  amount: unknown;
  installment: { no: number | null; count: number | null } | null;
  // Presente solo per una quota "spalmata sul Budget" (Expense.
  // budgetSpreadPeriods) — l'importo pieno originale, mostrato accanto alla
  // quota per non confonderla con una rata vera ancora da pagare (qui
  // l'intero importo è già uscito dal conto, subito).
  spreadTotalAmount: number | null;
  isRecurring: boolean;
};

// Ambra quando va bene, non teal — terzo accento dedicato al budget (Direzione
// "Fresh Slate, Brillante"), corallo solo per il superamento. Lo stato non è
// mai affidato al solo colore: la cifra sopra lo dice a parole.
function BudgetBar({ percentUsed }: { percentUsed: number }) {
  const clamped = Math.min(100, Math.max(0, percentUsed));
  const overBudget = percentUsed > 100;
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      aria-label="Budget usato"
      className="h-2 w-full rounded-full bg-ink-100 dark:bg-ink-800"
    >
      <div
        className={`h-2 rounded-full ${overBudget ? "bg-coral-600 dark:bg-coral-400" : "bg-amber-500 dark:bg-amber-400"}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;
const shortDateFormatter = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", timeZone: "UTC" });

// La risposta alla domanda per cui si apre l'app: "quanto posso ancora
// spendere fino al 26?". Una frase con una cifra, non tre riquadri uguali da
// confrontare — e lo sforamento detto a parole, non solo con la barra rossa.
function BudgetHero({
  budgetAmount,
  budgetSpent,
  refundIncome,
  periodStart,
  periodEnd,
}: {
  budgetAmount: number | null;
  budgetSpent: number;
  refundIncome: number;
  periodStart: Date;
  periodEnd: Date;
}) {
  // Letto una volta al montaggio (inizializzatore di useState, non nel
  // render): basta per "giorni rimasti", e tiene il render puro.
  const [now] = useState(() => Date.now());

  if (budgetAmount == null) {
    return (
      <Card className="flex flex-col items-start gap-3 p-5">
        <p className="text-base font-medium text-ink-950 dark:text-ink-50">Nessun Budget impostato</p>
        <p className="text-sm text-ink-600 dark:text-ink-400">
          Imposta quanto vuoi spendere al mese: qui vedrai ogni giorno quanto ti resta.
        </p>
        <Link href="/budget" className={buttonVariants({ size: "sm" })}>
          Imposta il Budget
        </Link>
      </Card>
    );
  }

  const isPast = periodEnd.getTime() < now;
  const isFuture = periodStart.getTime() > now;
  // Giorni rimasti, oggi compreso (il 26 = "ultimo giorno").
  const daysLeft = Math.max(1, Math.ceil((periodEnd.getTime() - now) / DAY_MS));
  const remaining = budgetAmount - budgetSpent;
  const over = remaining < 0;
  const percentUsed = budgetAmount > 0 ? (budgetSpent / budgetAmount) * 100 : 0;

  const label = over
    ? isPast
      ? "Budget sforato di"
      : "Hai sforato il Budget di"
    : isPast
      ? "Avanzati dal Budget"
      : "Puoi ancora spendere";

  let detail: string;
  if (isPast) detail = `Periodo chiuso il ${shortDateFormatter.format(periodEnd)}.`;
  else if (isFuture) detail = `Periodo che inizia il ${shortDateFormatter.format(periodStart)}.`;
  else if (over)
    detail =
      daysLeft === 1 ? "Oggi è l'ultimo giorno del periodo." : `Mancano ${daysLeft} giorni alla fine del periodo.`;
  else
    detail =
      daysLeft === 1
        ? "Oggi è l'ultimo giorno del periodo."
        : `fino al ${shortDateFormatter.format(periodEnd)} · ${daysLeft} giorni, circa ${formatAmount(
            remaining / daysLeft
          )} al giorno`;

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-col gap-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm text-ink-700 dark:text-ink-300">{label}</p>
          <Link href="/budget" className="text-xs font-medium text-teal-600 hover:underline dark:text-teal-400">
            Gestisci
          </Link>
        </div>
        <p
          className={`text-4xl font-semibold tracking-tight tabular-nums ${
            over ? "text-coral-600 dark:text-coral-400" : "text-ink-950 dark:text-ink-50"
          }`}
        >
          {formatAmount(Math.abs(remaining))}
        </p>
        <p className="text-sm text-ink-600 dark:text-ink-400">{detail}</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <BudgetBar percentUsed={percentUsed} />
        <div className="flex items-baseline justify-between gap-3 text-xs text-ink-600 tabular-nums dark:text-ink-400">
          <span>
            Speso {formatAmount(budgetSpent)} di {formatAmount(budgetAmount)}
          </span>
          <span>{Math.round(percentUsed)}%</span>
        </div>
        {refundIncome > 0 && (
          // Spiega perché questo tetto è più alto di quello impostato in
          // "Budget" — vedi computeEffectiveMonthlyBudget.
          <p className="text-xs text-ink-600 dark:text-ink-400">
            Il Budget include +{formatAmount(refundIncome)} di rimborsi ricevuti in questo periodo.
          </p>
        )}
      </div>
    </Card>
  );
}

// Risponde direttamente a "cosa concorre al budget di questo mese": stessa
// identica selezione di budgetSpent (server/routers/dashboard.ts), riga per
// riga — una spesa a rate qui appare per la sola rata di competenza di
// questo periodo, non per l'importo intero come nella pagina "Movimenti".
// Cliccabile: la spesa a monte può essere stata decisa in un periodo diverso
// da quello mostrato (una rata in scadenza ora, comprata il mese scorso) —
// vedi expense.getById.
function BudgetBreakdownSection({
  lines,
  onEditExpense,
}: {
  lines: BudgetLineItem[];
  onEditExpense: (expenseId: string) => void;
}) {
  if (lines.length === 0) return null;

  return (
    <CollapsibleSection title="Spese nel Budget" count={lines.length} defaultOpen>
      <div className="flex flex-col gap-3">
        {groupByCalendarDay(lines, (line) => line.date).map((group) => {
          // Somma delle righe del giorno, non delle spese intere — una rata
          // o una quota spalmata contano qui per il loro importo di
          // competenza, stessa logica della singola riga sotto (Rule 1: non
          // doppiare mai la spesa intera e la sua rata).
          const dayTotal = group.items.reduce((sum, line) => sum + Number(line.amount), 0);
          return (
            <div key={group.key} className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-600 dark:text-ink-400">
                  {group.label ?? dateFormatter.format(group.date)}
                </p>
                <p className="text-xs font-medium text-ink-600 tabular-nums dark:text-ink-400">speso {formatAmount(dayTotal)}</p>
              </div>
              {group.items.map((line) => {
                // Una riga "spalmata sul Budget" riusa lo stesso campo
                // installment (per la dicitura "rata N/count") di una rata
                // vera, ma non lo è: qui l'importo intero è già uscito dal
                // conto, non c'è nessuna scadenza futura — vedi spreadTotalAmount.
                const isSpread = line.spreadTotalAmount != null;
                const meta = [
                  line.accountName,
                  line.installment && !isSpread ? "scadenza" : null,
                  line.isRecurring ? "🔁 Ricorrente" : null,
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <button
                    key={line.id}
                    type="button"
                    className="w-full text-left"
                    onClick={() => onEditExpense(line.expenseId)}
                  >
                    <Card className="flex flex-row items-center justify-between gap-3 p-3 transition-colors hover:bg-ink-100 dark:hover:bg-ink-800">
                      <div className="flex min-w-0 items-center gap-3">
                        <IconChip icon={line.categoryIcon} tintKey={line.description} />
                        <div className="min-w-0">
                          <p className="truncate text-sm text-ink-800 dark:text-ink-200">
                            {line.description}
                            {line.installment &&
                              ` · rata ${line.installment.no}/${line.installment.count}${
                                isSpread ? ` (spesa ${formatAmount(line.spreadTotalAmount)})` : ""
                              }`}
                          </p>
                          {meta && <p className="truncate text-xs text-ink-600 dark:text-ink-400">{meta}</p>}
                        </div>
                      </div>
                      <span className="shrink-0 text-sm font-medium text-coral-600 tabular-nums dark:text-coral-400">
                        {formatAmount(-Number(line.amount))}
                      </span>
                    </Card>
                  </button>
                );
              })}
            </div>
          );
        })}
        <p className="text-xs text-ink-600 dark:text-ink-400">
          Le spese che contano nel Budget: carta e contanti alla data d&apos;acquisto, rate alla scadenza, spese
          spalmate una quota al mese. Tocca una riga per modificarla.
        </p>
      </div>
    </CollapsibleSection>
  );
}

export function DashboardClient() {
  const utils = trpc.useUtils();
  // undefined => periodo corrente (il server sceglie "oggi"); una volta che
  // si naviga altrove diventa una data concreta dentro il periodo mostrato.
  const [referenceDate, setReferenceDate] = useSharedReferenceDate();
  const { data, isLoading } = trpc.dashboard.summary.useQuery({ referenceDate });
  const [editingExpense, setEditingExpense] = useState<EditableExpense | null>(null);

  // "Spese nel Budget" può riferirsi a una spesa decisa in un periodo
  // diverso da quello mostrato (una rata in scadenza ora, comprata il mese
  // scorso) — recuperata al volo con expense.getById invece di limitarsi ai
  // dati già caricati per il periodo corrente.
  async function handleEditExpenseById(expenseId: string) {
    try {
      const expense = await utils.expense.getById.fetch({ id: expenseId });
      setEditingExpense(expense);
    } catch {
      toast.error("Impossibile trovare la spesa.");
    }
  }

  if (isLoading || !data) {
    // Sagome della stessa forma del contenuto: niente salto di layout quando
    // i dati arrivano.
    return (
      <div className="flex w-full max-w-2xl flex-col gap-5" aria-busy="true" aria-label="Caricamento">
        <div className="mx-auto h-11 w-56 animate-pulse rounded-lg bg-ink-100 dark:bg-ink-900" />
        <div className="h-44 animate-pulse rounded-xl bg-ink-100 dark:bg-ink-900" />
        <div className="h-16 animate-pulse rounded-xl bg-ink-100 dark:bg-ink-900" />
        <div className="h-11 animate-pulse rounded-lg bg-ink-100 dark:bg-ink-900" />
      </div>
    );
  }

  const {
    period,
    isCurrentPeriod,
    totalIncome,
    totalExpense,
    available,
    monthlyBudget,
    refundIncome,
    budgetSpent,
    budgetLines,
  } = data;

  // shiftPeriods vuole Date reali — ricostruito esplicitamente invece di
  // fidarsi del tipo inferito da tRPC (stessa cautela di app/report/ReportClient.tsx).
  const anchorPeriod: FinancialPeriod = {
    start: new Date(period.start),
    end: new Date(period.end),
    key: period.key,
  };
  function goToPreviousPeriod() {
    setReferenceDate(shiftPeriods(anchorPeriod, -1).start);
  }
  function goToNextPeriod() {
    setReferenceDate(shiftPeriods(anchorPeriod, 1).start);
  }
  function goToCurrentPeriod() {
    setReferenceDate(undefined);
  }
  const budgetAmount = monthlyBudget != null ? Number(monthlyBudget) : null;

  return (
    // h-full: riempie lo spazio che <main> in app/page.tsx gli lascia (a sua
    // volta min-h-0 flex-1 dentro un contenitore h-dvh) — così l'intestazione
    // sotto è ferma per davvero fin dal primo pixel di scroll, non solo dopo
    // averla "raggiunta" come con position: sticky. Solo il div con
    // overflow-y-auto più sotto scorre.
    <div className="flex h-full w-full max-w-2xl flex-col">
      <div className="flex flex-col gap-4 pb-4">
        <h1 className="sr-only">Home</h1>
        <PeriodSwitcher
          start={new Date(period.start)}
          end={new Date(period.end)}
          isCurrent={isCurrentPeriod}
          onPrevious={goToPreviousPeriod}
          onNext={goToNextPeriod}
          onToday={goToCurrentPeriod}
        />

        <BudgetHero
          budgetAmount={budgetAmount}
          budgetSpent={Number(budgetSpent)}
          refundIncome={Number(refundIncome)}
          periodStart={new Date(period.start)}
          periodEnd={new Date(period.end)}
        />

        {/* Tre cifre di contesto in una sola riga, non tre card in gara col
            Budget. "Saldo conti" (non più "Disponibile", ambiguo col Budget):
            è la somma dei saldi dei conti reali, vedi dashboard.summary. */}
        <dl className="grid grid-cols-3 divide-x divide-ink-200 rounded-xl border border-ink-200 bg-white py-3 text-center dark:divide-ink-800 dark:border-ink-800 dark:bg-ink-900">
          <div className="flex flex-col gap-0.5 px-2">
            <dt className="text-xs text-ink-600 dark:text-ink-400">Entrate</dt>
            <dd className="text-sm font-semibold text-teal-600 tabular-nums dark:text-teal-400">
              {formatAmount(totalIncome)}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5 px-2">
            <dt className="text-xs text-ink-600 dark:text-ink-400">Spese</dt>
            <dd className="text-sm font-semibold text-coral-600 tabular-nums dark:text-coral-400">
              {formatAmount(totalExpense)}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5 px-2">
            <dt className="text-xs text-ink-600 dark:text-ink-400">Saldo conti</dt>
            <dd className="text-sm font-semibold text-ink-950 tabular-nums dark:text-ink-50">{formatAmount(available)}</dd>
          </div>
        </dl>

        <div className="flex flex-wrap justify-center gap-2">
          <NewExpenseDialog />
          <NewIncomeDialog />
          <NewTransferDialog />
        </div>
      </div>

      {/* min-h-0 è necessario perché un figlio flex non si restringa oltre
          il contenuto e forzi lo scroll sull'antenato invece che qui. */}
      <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto pt-2 pb-4">
        <BudgetBreakdownSection lines={budgetLines} onEditExpense={handleEditExpenseById} />

        {/* Saldo conti (vedi "Conti"), Impegni futuri, Movimenti di cassa e
            Spese e entrate vivono in /movimenti — restano necessari, ma qui
            occupavano spazio senza essere il primo motivo per cui si apre la
            dashboard ogni giorno. */}
        <Link
          href="/movimenti"
          className="flex items-center justify-between rounded-xl border border-ink-200 bg-white px-4 py-3 text-sm font-medium text-ink-800 shadow-sm transition-colors hover:bg-ink-50 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-100 dark:hover:bg-ink-800"
        >
          Vedi tutti i movimenti
          <ChevronRight className="size-4 shrink-0 text-teal-600 dark:text-teal-400" />
        </Link>
      </div>

      <EditExpenseDialog
        key={editingExpense?.id ?? "none"}
        expense={editingExpense}
        open={editingExpense !== null}
        onOpenChange={(open) => !open && setEditingExpense(null)}
      />
    </div>
  );
}

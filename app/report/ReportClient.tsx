"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { trpc } from "@/lib/trpc/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PeriodSwitcher, useSharedReferenceDate } from "../PeriodSwitcher";
import {
  GRANULARITY_PERIOD_COUNT,
  getCurrentFinancialPeriod,
  getRecentPeriods,
  shiftPeriods,
} from "@/lib/domain/period";
import { REPORT_GRANULARITIES, type ReportGranularity } from "@/lib/domain/enums";
import { REPORT_GRANULARITY_LABELS } from "@/lib/domain/labels";
import { WeeklyBudgetSection } from "./WeeklyBudgetSection";
import { BudgetByCategorySection } from "./BudgetByCategorySection";

// timeZone: "UTC" su entrambi — vedi il commento sull'omonimo dateFormatter
// in DashboardClient.tsx: i confini di periodo sono mezzanotte UTC, senza
// forzare il fuso qui il browser li fa scivolare al giorno dopo.
const dateFormatter = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", timeZone: "UTC" });
const monthFormatter = new Intl.DateTimeFormat("it-IT", { month: "short", timeZone: "UTC" });
const currencyFormatter = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });

function formatAmount(value: unknown) {
  return currencyFormatter.format(Number(value));
}

// Quale report è aperto. Stato puramente di interfaccia (nessuna
// persistenza, niente che attraversi il confine client/server), quindi qui e
// non in lib/domain/enums.ts.
//
// Un selettore invece di impilare tutti i report nella stessa pagina: così
// gira SOLO la query del report che stai guardando. Non è un dettaglio di
// stile — la sola "Panoramica" fa ~25 query (il grafico andamento ne fa 2 per
// ciascuno dei 12 periodi), e su Azure SQL piano free pagarle tutte ad ogni
// apertura per poi guardarne una era il vero costo di questa pagina.
const REPORT_VIEWS = [
  { id: "OVERVIEW", label: "Panoramica" },
  { id: "WEEKLY", label: "Settimane" },
  { id: "BUDGET_BY_CATEGORY", label: "Budget/categorie" },
] as const;

type ReportView = (typeof REPORT_VIEWS)[number]["id"];

type CategoryExpenseItem = {
  id: string;
  date: Date | string;
  description: string;
  categoryName: string;
  amount: unknown;
};

type CategoryBreakdownItem = {
  categoryId: string;
  name: string;
  icon: string | null;
  amount: unknown;
  percent: number;
  expenses: CategoryExpenseItem[];
};

// Una tavolozza fissa, non i colori dell'utente: Category.color esiste nello
// schema ma oggi non c'è un picker per impostarlo (solo l'icona) — finché non
// c'è, ogni fetta prende un colore per posizione (ciclico se le categorie
// superano la tavolozza), stabile perché categoryBreakdown è sempre ordinato
// per importo decrescente. Stessa tavolozza di "Fresh Slate, Brillante"
// (teal/corallo/ambra + le stesse tinte extra usate nel mockup di confronto).
const CHART_COLORS = [
  "#00b8a9",
  "#ff4433",
  "#ffb100",
  "#7c5cfc",
  "#2da9ff",
  "#8bd450",
  "#ff4fa3",
  "#009488",
];

// Torta via conic-gradient CSS puro — nessuna libreria di grafici, stesso
// principio di BudgetBar/TrendChart. L'ultima fetta arriva sempre esattamente
// al 100% (non alla somma degli step precedenti): la somma dei percent
// arrotondati singolarmente potrebbe non fare esattamente 100, lasciando
// altrimenti uno spicchio vuoto visibile all'inizio/fine del cerchio.
function CategoryPieChart({ items }: { items: CategoryBreakdownItem[] }) {
  // Somme cumulative senza mutare una variabile locale nel map (il linter
  // di React Compiler lo segnala anche se qui sarebbe innocuo, essendo
  // locale a questo render) — un prefix-sum immutabile calcolato a parte.
  const cumulativeEnds = items.reduce<number[]>((acc, item) => {
    const previous = acc.length > 0 ? acc[acc.length - 1] : 0;
    return [...acc, previous + item.percent];
  }, []);

  const stops = items.map((item, index) => {
    const color = CHART_COLORS[index % CHART_COLORS.length];
    const start = index === 0 ? 0 : cumulativeEnds[index - 1];
    const end = index === items.length - 1 ? 100 : cumulativeEnds[index];
    return `${color} ${start}% ${end}%`;
  });

  return (
    <div
      className="mx-auto size-48 shrink-0 rounded-full"
      style={{ background: `conic-gradient(${stops.join(", ")})` }}
      role="img"
      aria-label="Ripartizione delle spese per categoria"
    />
  );
}

// Legenda sotto la torta: stesso colore della fetta come badge percentuale,
// non più una barra — la torta è già il confronto visivo, questa lista serve
// solo a leggere nome/importo esatti. Cliccabile: risponde a "cosa è stato
// classificato così" mostrando le spese vere e proprie dietro la fetta,
// invece di fermarsi al totale.
function CategoryRow({ item, color }: { item: CategoryBreakdownItem; color: string }) {
  const [open, setOpen] = useState(false);
  const hasExpenses = item.expenses.length > 0;

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        className="flex items-center gap-3 text-left disabled:cursor-default"
        onClick={() => setOpen((v) => !v)}
        disabled={!hasExpenses}
      >
        <span
          className="flex h-6 min-w-11 shrink-0 items-center justify-center rounded-md px-1.5 text-xs font-semibold text-black"
          style={{ backgroundColor: color }}
        >
          {item.percent.toFixed(0)}%
        </span>
        <span className="min-w-0 flex-1 truncate text-sm text-ink-800 dark:text-ink-200">
          {item.icon ? `${item.icon} ` : ""}
          {item.name}
        </span>
        <span className="shrink-0 text-sm font-medium text-ink-950 dark:text-ink-50">{formatAmount(item.amount)}</span>
        {hasExpenses && (
          <ChevronDown className={`size-4 shrink-0 text-ink-600 transition-transform ${open ? "rotate-180" : ""}`} />
        )}
      </button>
      {open && hasExpenses && (
        <div className="flex flex-col gap-1 rounded-lg border border-ink-200 bg-white p-2 dark:border-ink-800 dark:bg-ink-900">
          {item.expenses.map((expense) => (
            <div key={expense.id} className="flex items-center justify-between gap-2 px-2 py-1.5">
              <div className="min-w-0">
                <p className="truncate text-sm text-ink-800 dark:text-ink-200">{expense.description}</p>
                <p className="truncate text-xs text-ink-600 dark:text-ink-400">
                  {dateFormatter.format(new Date(expense.date))}
                  {expense.categoryName !== item.name ? ` · ${expense.categoryName}` : ""}
                </p>
              </div>
              <span className="shrink-0 text-sm font-medium text-coral-600 dark:text-coral-400">
                {formatAmount(expense.amount)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

type TrendPoint = {
  period: { start: Date | string; end: Date | string; key: string };
  totalIncome: unknown;
  totalExpense: unknown;
};

// Nessuna libreria di grafici (coerente con BudgetBar in DashboardClient.tsx)
// — due barre per periodo, altezza relativa al valore più alto tra tutti i
// periodi/serie mostrati, così le colonne restano comparabili tra loro.
// Ogni colonna è un pulsante: su telefono il "title" al passaggio del mouse
// non esiste, quindi i valori del periodo toccato compaiono sotto il grafico
// (di default l'ultimo periodo).
function TrendChart({ trend }: { trend: TrendPoint[] }) {
  const maxValue = Math.max(1, ...trend.flatMap((t) => [Number(t.totalIncome), Number(t.totalExpense)]));
  const maxBarHeight = 96;
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selected = trend.find((t) => t.period.key === selectedKey) ?? trend[trend.length - 1];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-4 text-xs text-ink-600 dark:text-ink-400">
        <span className="flex items-center gap-1">
          <span className="size-2 rounded-full bg-teal-500 dark:bg-teal-400" /> Entrate
        </span>
        <span className="flex items-center gap-1">
          <span className="size-2 rounded-full bg-coral-500 dark:bg-coral-400" /> Spese
        </span>
      </div>
      <div className="flex items-end justify-between gap-2">
        {trend.map((t) => {
          const incomeHeight = (Number(t.totalIncome) / maxValue) * maxBarHeight;
          const expenseHeight = (Number(t.totalExpense) / maxValue) * maxBarHeight;
          return (
            <button
              type="button"
              key={t.period.key}
              onClick={() => setSelectedKey(t.period.key)}
              aria-pressed={selected?.period.key === t.period.key}
              className={`flex flex-1 flex-col items-center gap-1 rounded-md py-1 ${
                selected?.period.key === t.period.key ? "bg-ink-100 dark:bg-ink-800" : ""
              }`}
              aria-label={`${dateFormatter.format(new Date(t.period.start))} → ${dateFormatter.format(new Date(t.period.end))} · Entrate ${formatAmount(
                t.totalIncome
              )} · Spese ${formatAmount(t.totalExpense)}`}
            >
              <div className="flex items-end gap-1" style={{ height: maxBarHeight }}>
                <div className="w-2.5 rounded-t bg-teal-500 dark:bg-teal-400" style={{ height: incomeHeight }} />
                <div className="w-2.5 rounded-t bg-coral-500 dark:bg-coral-400" style={{ height: expenseHeight }} />
              </div>
              <span className="text-[11px] text-ink-600 dark:text-ink-400">
                {monthFormatter.format(new Date(t.period.start))}
              </span>
            </button>
          );
        })}
      </div>
      {selected && (
        <p className="text-center text-xs text-ink-700 tabular-nums dark:text-ink-300" aria-live="polite">
          {dateFormatter.format(new Date(selected.period.start))} → {dateFormatter.format(new Date(selected.period.end))}:{" "}
          <span className="text-teal-600 dark:text-teal-400">entrate {formatAmount(selected.totalIncome)}</span> ·{" "}
          <span className="text-coral-600 dark:text-coral-400">spese {formatAmount(selected.totalExpense)}</span>
        </p>
      )}
    </div>
  );
}

// Mensile/Trimestrale/Annuale — un semplice controllo segmentato, 3 opzioni
// fisse non giustificano un <Select>. Mostrato solo per la Panoramica: gli
// altri report ragionano sempre e solo sul singolo periodo mostrato (un
// budget settimanale "trimestrale" non avrebbe senso).
function GranularitySelector({
  value,
  onChange,
}: {
  value: ReportGranularity;
  onChange: (value: ReportGranularity) => void;
}) {
  return (
    <div className="flex justify-center gap-2">
      {REPORT_GRANULARITIES.map((granularity) => (
        <Button
          key={granularity}
          size="sm"
          variant={granularity === value ? "default" : "outline"}
          onClick={() => onChange(granularity)}
        >
          {REPORT_GRANULARITY_LABELS[granularity]}
        </Button>
      ))}
    </div>
  );
}

function ReportViewSelector({ value, onChange }: { value: ReportView; onChange: (value: ReportView) => void }) {
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {REPORT_VIEWS.map((view) => (
        <Button
          key={view.id}
          size="sm"
          variant={view.id === value ? "default" : "outline"}
          onClick={() => onChange(view.id)}
        >
          {view.label}
        </Button>
      ))}
    </div>
  );
}

export function ReportClient() {
  const [view, setView] = useState<ReportView>("OVERVIEW");
  const [granularity, setGranularity] = useState<ReportGranularity>("MONTHLY");
  // Stessa convenzione di navigazione periodo di DashboardClient.tsx:
  // undefined => periodo corrente, altrimenti una data concreta al suo
  // interno. Cambiare granularità mantiene lo stesso periodo-ancora (quello
  // più recente della finestra) e ricalcola solo la dimensione della
  // finestra, invece di saltare sempre a "oggi".
  const [referenceDate, setReferenceDate] = useSharedReferenceDate();
  const [onlyRecurring, setOnlyRecurring] = useState(true);

  // Testata (periodo mostrato, estremi della finestra, "siamo su oggi?")
  // calcolata qui e non letta dalla risposta di un report: getFinancialPeriod
  // & co. sono funzioni pure su UTC (lib/domain/period.ts), identiche sul
  // client e sul server. Così le frecce e le etichette funzionano subito,
  // senza dipendere da quale report è aperto né aspettare la sua query.
  const anchorPeriod = getCurrentFinancialPeriod(referenceDate);
  const isCurrentPeriod = anchorPeriod.key === getCurrentFinancialPeriod().key;
  const periodsInWindow = GRANULARITY_PERIOD_COUNT[granularity];
  // Solo la Panoramica aggrega più periodi: per gli altri report la finestra
  // è sempre il periodo mostrato, qualunque sia la granularità scelta prima.
  const windowPeriods = getRecentPeriods(view === "OVERVIEW" ? periodsInWindow : 1, anchorPeriod.start);
  const windowStart = windowPeriods[windowPeriods.length - 1].start;
  const windowEnd = anchorPeriod.end;

  const summary = trpc.report.summary.useQuery(
    { referenceDate, granularity },
    { enabled: view === "OVERVIEW" }
  );
  const weeklyBudget = trpc.report.weeklyBudget.useQuery({ referenceDate }, { enabled: view === "WEEKLY" });
  const budgetByCategory = trpc.report.budgetByCategory.useQuery(
    { referenceDate, onlyRecurring },
    { enabled: view === "BUDGET_BY_CATEGORY" }
  );

  // shiftPeriods(anchorPeriod, ±N) salta l'intera finestra in un colpo (es. un
  // trimestre intero, non un periodo alla volta) — anchorPeriod è sempre il
  // periodo più recente della finestra corrente.
  function goToPreviousWindow() {
    setReferenceDate(shiftPeriods(anchorPeriod, -(view === "OVERVIEW" ? periodsInWindow : 1)).start);
  }
  function goToNextWindow() {
    setReferenceDate(shiftPeriods(anchorPeriod, view === "OVERVIEW" ? periodsInWindow : 1).start);
  }
  function goToCurrentWindow() {
    setReferenceDate(undefined);
  }

  return (
    <div className="flex w-full max-w-xl flex-col gap-8">
      <div className="flex flex-col gap-3">
        <h1 className="text-xl font-semibold text-ink-950 dark:text-ink-50">Report</h1>
        <ReportViewSelector value={view} onChange={setView} />
        {view === "OVERVIEW" && <GranularitySelector value={granularity} onChange={setGranularity} />}
        <PeriodSwitcher
          start={windowStart}
          end={windowEnd}
          isCurrent={isCurrentPeriod}
          onPrevious={goToPreviousWindow}
          onNext={goToNextWindow}
          onToday={goToCurrentWindow}
        />
      </div>

      {view === "OVERVIEW" &&
        (summary.data ? (
          <>
            <div className="flex flex-col gap-4">
              <h2 className="text-sm font-medium text-ink-600 dark:text-ink-400">Dove vanno i miei soldi</h2>
              <div className="flex items-center justify-center gap-8">
                <div className="flex flex-col items-center gap-1">
                  <span className="text-xs text-ink-600 dark:text-ink-400">Entrate</span>
                  <span className="text-lg font-semibold text-teal-600 tabular-nums dark:text-teal-400">
                    {formatAmount(summary.data.totalIncome)}
                  </span>
                </div>
                <div className="flex flex-col items-center gap-1">
                  <span className="text-xs text-ink-600 dark:text-ink-400">Spese</span>
                  <span className="text-lg font-semibold text-coral-600 tabular-nums dark:text-coral-400">
                    {formatAmount(summary.data.totalExpense)}
                  </span>
                </div>
              </div>

              {/* "di cui ricorrenti", non un terzo totale affiancato: è un
                  sottoinsieme di Spese (le spese col flag "Spesa ricorrente"),
                  non una grandezza indipendente — vedi totalRecurringExpense
                  in server/routers/report.ts. */}
              <p className="text-center text-xs text-ink-600 dark:text-ink-400">
                di cui spese ricorrenti:{" "}
                <span className="font-medium">{formatAmount(summary.data.totalRecurringExpense)}</span>
                {Number(summary.data.totalExpense) > 0 &&
                  ` (${((Number(summary.data.totalRecurringExpense) / Number(summary.data.totalExpense)) * 100).toFixed(0)}%)`}
              </p>

              {summary.data.categoryBreakdown.length === 0 ? (
                <p className="text-center text-sm text-ink-600 dark:text-ink-400">Nessuna spesa in questo periodo.</p>
              ) : (
                <>
                  <CategoryPieChart items={summary.data.categoryBreakdown} />
                  <div className="flex flex-col gap-2">
                    {summary.data.categoryBreakdown.map((item, index) => (
                      <CategoryRow key={item.categoryId} item={item} color={CHART_COLORS[index % CHART_COLORS.length]} />
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="flex flex-col gap-3">
              <h2 className="text-sm font-medium text-ink-600 dark:text-ink-400">
                Andamento (ultimi {summary.data.trend.length} periodi)
              </h2>
              <Card className="p-4">
                <TrendChart trend={summary.data.trend} />
              </Card>
            </div>
          </>
        ) : (
          <p className="text-sm text-ink-600 dark:text-ink-400">Caricamento…</p>
        ))}

      {view === "WEEKLY" &&
        (weeklyBudget.data ? (
          <WeeklyBudgetSection
            weeks={weeklyBudget.data.weeks}
            monthlyBudget={weeklyBudget.data.monthlyBudget}
            budgetSpent={weeklyBudget.data.budgetSpent}
            isCurrentPeriod={weeklyBudget.data.isCurrentPeriod}
          />
        ) : (
          <p className="text-sm text-ink-600 dark:text-ink-400">Caricamento…</p>
        ))}

      {view === "BUDGET_BY_CATEGORY" &&
        (budgetByCategory.data ? (
          <BudgetByCategorySection
            data={budgetByCategory.data}
            onlyRecurring={onlyRecurring}
            onOnlyRecurringChange={setOnlyRecurring}
          />
        ) : (
          <p className="text-sm text-ink-600 dark:text-ink-400">Caricamento…</p>
        ))}
    </div>
  );
}

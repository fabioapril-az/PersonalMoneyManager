import { CSV_BOM, formatCsvAmount, formatCsvBoolean, formatCsvDate, toCsv } from "@/lib/domain/csv";
import { PAYMENT_PLAN_TYPE_LABELS, CASH_MOVEMENT_TYPE_LABELS } from "@/lib/domain/labels";
import type { PaymentPlanType, CashMovementType } from "@/lib/domain/enums";
import type { FinancialPeriod } from "@/lib/domain/period";
import { computeBudgetForPeriod } from "./computeBudgetForPeriod";
import { settleOverdueCardCharges } from "./settleOverdueCardCharges";
import type { Context } from "./context";

/**
 * I quattro export CSV della pagina "Esporta" (app/esporta). Tutti sul
 * singolo periodo 27->26 mostrato, mai su tutto lo storico.
 *
 *   - "spese":      ogni spesa del periodo, nessun filtro — per data della
 *                   DECISIONE di spesa (Expense.date, Rule 4: mai spostata);
 *   - "ricorrenti": le sole spese marcate "Spesa ricorrente"
 *                   (Expense.isRecurringCost) — un sottoinsieme di "spese",
 *                   stesse colonne, così i due file sono confrontabili riga
 *                   per riga;
 *   - "budget":     le righe che compongono il Budget del periodo, cioè
 *                   esattamente quello che mostra "Spese nel Budget"
 *                   (computeBudgetForPeriod). Colonne DIVERSE dagli altri due,
 *                   necessariamente: qui una riga non è sempre una spesa —
 *                   può essere la singola rata dovuta nel periodo o la quota
 *                   di una spesa spalmata, e l'importo della riga non è
 *                   l'importo della spesa. Le colonne "Tipo riga" e "Importo
 *                   totale spesa" servono a non far sembrare un errore un
 *                   importo che non corrisponde alla spesa ricordata.
 *   - "cassa":      i Movimenti di cassa del periodo (PRD Rule 5) — cosa è
 *                   successo DAVVERO sui conti, per data di CashMovement, non
 *                   di Expense/Income. Una rata o un addebito carta pagati in
 *                   questo periodo compaiono qui anche se la spesa che li ha
 *                   generati è stata decisa in un periodo precedente — è
 *                   l'unico dei quattro sopra a poter contenere righe che
 *                   "spese"/"ricorrenti" non hanno, per lo stesso motivo per
 *                   cui "Movimenti di cassa" (app/movimenti) è una sezione
 *                   separata da "Spese e entrate".
 *   - "tutto":      "spese" e "cassa" uniti in un solo file, una colonna
 *                   "Fonte" a distinguere le righe — per chi preferisce un
 *                   solo export con tutto dentro piuttosto che incrociare più
 *                   file a mano. Le colonne che non si applicano a una riga
 *                   (es. "Ricorrente" per un movimento di cassa) restano
 *                   vuote: è un insieme di due viste diverse appiattito in
 *                   una tabella, non una quinta vista con una sua logica.
 *
 * Il formato (";", virgola decimale, BOM) e il perché stanno in
 * lib/domain/csv.ts.
 */

export const EXPORT_DATASETS = ["spese", "ricorrenti", "budget", "cassa", "tutto"] as const;
export type ExportDataset = (typeof EXPORT_DATASETS)[number];

export const EXPORT_DATASET_LABELS: Record<ExportDataset, string> = {
  spese: "Tutte le spese",
  ricorrenti: "Solo spese ricorrenti",
  budget: "Spese nel Budget",
  cassa: "Movimenti di cassa",
  tutto: "Tutto insieme",
};

const EXPENSE_HEADER = [
  "Data",
  "Descrizione",
  "Categoria",
  "Sottocategoria",
  "Conto",
  "Importo",
  "Pagamento",
  "Rate",
  "Ricorrente",
  "Esclusa dal Budget",
  "Spalmata su (mesi)",
  "Da ricorrenza",
  "Note",
];

const BUDGET_HEADER = [
  "Data",
  "Descrizione",
  "Categoria",
  "Sottocategoria",
  "Conto",
  "Importo nel Budget",
  "Tipo riga",
  "Rata",
  "Importo totale spesa",
  "Ricorrente",
];

const CASH_MOVEMENT_HEADER = ["Data", "Descrizione", "Conto", "Tipo", "Importo", "Rata", "Nel Budget"];

// Stessa regola di selectBudgetExpenses (lib/domain/budget.ts) e delle rate in
// computeBudgetForPeriod: fuori se la spesa è "Escludi dal Budget" o se il
// conto è "non soldi tuoi" (ticket pasto ecc.).
function inBudgetCell(expenseExcluded: boolean, accountExcludedFromTotals: boolean) {
  return formatCsvBoolean(!expenseExcluded && !accountExcludedFromTotals);
}

// Export di riscontro ("Tutto insieme"): una riga per ogni cosa inserita, da
// spuntare contro conto corrente, estratto carta, PayPal... Per una spesa a
// rate servono sia il totale (per riconoscere l'acquisto) sia la rata (per
// riconoscere l'uscita) — da qui le due colonne di importo.
const ALL_HEADER = [
  "Tipo riga",
  "Data",
  "Descrizione",
  "Categoria",
  "Sottocategoria",
  "Conto",
  "Pagamento",
  "Importo totale",
  "Rata",
  "Importo rata",
  "Rata pagata",
  "Ricorrente",
  "Nel Budget",
  "Note",
];

export async function buildExpenseExport(
  prisma: Context["prisma"],
  userId: string,
  dataset: ExportDataset,
  period: FinancialPeriod
): Promise<{ filename: string; content: string }> {
  // Categoria di primo livello + sottocategoria in due colonne separate:
  // nell'app una sottocategoria conta nel totale del genitore (vedi il report
  // per categoria), e in un foglio di calcolo serve poter fare entrambe le
  // letture senza rifare la gerarchia a mano.
  const categories = await prisma.category.findMany({
    where: { userId },
    select: { id: true, parentId: true, name: true },
  });
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  function categoryColumns(categoryId: string): [string, string] {
    const category = categoryById.get(categoryId);
    if (!category) return ["", ""];
    if (!category.parentId) return [category.name, ""];
    const parent = categoryById.get(category.parentId);
    return parent ? [parent.name, category.name] : [category.name, ""];
  }

  let content: string;
  switch (dataset) {
    case "budget":
      content = await buildBudgetCsv(prisma, userId, period, categoryColumns);
      break;
    case "cassa":
      content = toCsv(CASH_MOVEMENT_HEADER, cashMovementRows(await fetchCashMovements(prisma, userId, period)));
      break;
    case "tutto":
      content = await buildAllCsv(prisma, userId, period, categoryColumns);
      break;
    default:
      content = toCsv(
        EXPENSE_HEADER,
        expenseRows(await fetchExpenses(prisma, userId, period, dataset === "ricorrenti"), categoryColumns)
      );
  }

  return { filename: `${dataset}_${period.key}.csv`, content: CSV_BOM + content };
}

async function fetchExpenses(prisma: Context["prisma"], userId: string, period: FinancialPeriod, onlyRecurring: boolean) {
  return prisma.expense.findMany({
    // status "not PLANNED": una ricorrenza generata ma non ancora confermata
    // (PRD sezione 9) è un promemoria, non una spesa — non deve finire in un
    // export che poi si usa per fare i conti. Stesso filtro di report/dashboard.
    where: {
      userId,
      date: { gte: period.start, lte: period.end },
      status: { not: "PLANNED" },
      ...(onlyRecurring ? { isRecurringCost: true } : {}),
    },
    select: {
      date: true,
      description: true,
      categoryId: true,
      amount: true,
      notes: true,
      isRecurringCost: true,
      excludeFromBudget: true,
      budgetSpreadPeriods: true,
      recurringTemplateId: true,
      paymentPlan: {
        select: { type: true, installmentsCount: true, account: { select: { name: true, excludeFromTotals: true } } },
      },
    },
    orderBy: { date: "desc" },
  });
}

function expenseRows(
  expenses: Awaited<ReturnType<typeof fetchExpenses>>,
  categoryColumns: (categoryId: string) => [string, string]
) {
  return expenses.map((e) => {
    const [category, subcategory] = categoryColumns(e.categoryId);
    return [
      formatCsvDate(e.date),
      e.description,
      category,
      subcategory,
      e.paymentPlan?.account.name ?? "",
      formatCsvAmount(Number(e.amount)),
      e.paymentPlan ? (PAYMENT_PLAN_TYPE_LABELS[e.paymentPlan.type as PaymentPlanType] ?? e.paymentPlan.type) : "",
      // Vuoto, non "1", quando non è a rate: una colonna piena di 1 da
      // filtrare è rumore in un foglio di calcolo.
      (e.paymentPlan?.installmentsCount ?? 1) > 1 ? String(e.paymentPlan?.installmentsCount) : "",
      formatCsvBoolean(e.isRecurringCost),
      formatCsvBoolean(e.excludeFromBudget),
      e.budgetSpreadPeriods != null ? String(e.budgetSpreadPeriods) : "",
      formatCsvBoolean(e.recurringTemplateId != null),
      e.notes ?? "",
    ];
  });
}

async function buildBudgetCsv(
  prisma: Context["prisma"],
  userId: string,
  period: FinancialPeriod,
  categoryColumns: (categoryId: string) => [string, string]
) {
  const { budgetLines } = await computeBudgetForPeriod(prisma, userId, period);

  const rows = budgetLines.map((line) => {
    const [category, subcategory] = categoryColumns(line.categoryId);
    // "Quota" prima di "Rata": una riga spalmata ha entrambi i campi
    // valorizzati (installment porta il numero di quota), ed è la spalmatura
    // a spiegare l'importo ridotto.
    const kind = line.spreadTotalAmount != null ? "Quota spalmata" : line.installment != null ? "Rata" : "Spesa";
    return [
      formatCsvDate(line.date),
      line.description,
      category,
      subcategory,
      line.accountName ?? "",
      formatCsvAmount(Number(line.amount)),
      kind,
      line.installment?.no != null && line.installment.count != null
        ? `${line.installment.no}/${line.installment.count}`
        : "",
      // Compilato solo dove l'importo della riga NON è l'importo della spesa —
      // per una spesa intera ripetere lo stesso numero due volte sarebbe solo
      // una colonna in più da leggere.
      line.spreadTotalAmount != null ? formatCsvAmount(line.spreadTotalAmount) : "",
      formatCsvBoolean(line.isRecurringCost),
    ];
  });

  return toCsv(BUDGET_HEADER, rows);
}

async function fetchCashMovements(prisma: Context["prisma"], userId: string, period: FinancialPeriod) {
  // Senza questo, un addebito carta già scaduto ma non ancora "toccato" da
  // nessun'altra pagina (Dashboard/Movimenti, che lo saldano da sole ad ogni
  // apertura — vedi il commento su settleOverdueCardCharges) non avrebbe
  // ancora un CashMovement, e questo export lo ometterebbe anche se la banca
  // l'ha già addebitato per davvero: un export usato per il riscontro col
  // conto corrente deve essere sempre aggiornato, non dipendere dall'ultima
  // volta che è stata aperta un'altra pagina dell'app.
  await settleOverdueCardCharges(prisma, userId);

  // Filtrato per data di CashMovement, non di Expense/Income — stessa query
  // di dashboard.summary (server/routers/dashboard.ts), così questo export
  // mostra esattamente le righe della sezione "Movimenti di cassa".
  return prisma.cashMovement.findMany({
    where: { date: { gte: period.start, lte: period.end }, account: { userId } },
    include: {
      account: { select: { name: true } },
      paymentSchedule: {
        select: {
          installmentNo: true,
          paymentPlan: {
            select: {
              installmentsCount: true,
              account: { select: { excludeFromTotals: true } },
              expense: { select: { date: true, categoryId: true, isRecurringCost: true, excludeFromBudget: true } },
            },
          },
        },
      },
    },
    orderBy: { date: "desc" },
  });
}

// Una sola colonna "Data", col valore giusto da riscontrare col conto
// corrente secondo il tipo di riga — non sempre lo stesso campo:
//   - CARD_CHARGE: un singolo addebito in banca raggruppa più acquisti fatti
//     in giorni diversi del mese precedente, quindi qui ha senso la data
//     dell'acquisto (Expense.date), non quella dell'addebito;
//   - tutto il resto (rata, entrata, trasferimento...): il vero movimento
//     (m.date) è già la data esatta su cui la banca muove i soldi — per una
//     rata è la sua scadenza, non quella dell'acquisto originale del piano.
function cashMovementDate(m: Awaited<ReturnType<typeof fetchCashMovements>>[number]) {
  return m.type === "CARD_CHARGE" ? m.paymentSchedule?.paymentPlan.expense.date ?? m.date : m.date;
}

// Vuota per entrate/trasferimenti/rettifiche: non sono spese, la domanda
// "conta nel Budget?" non si pone.
function cashMovementInBudget(m: Awaited<ReturnType<typeof fetchCashMovements>>[number]) {
  const plan = m.paymentSchedule?.paymentPlan;
  return plan ? inBudgetCell(plan.expense.excludeFromBudget, plan.account.excludeFromTotals) : "";
}

function cashMovementRows(movements: Awaited<ReturnType<typeof fetchCashMovements>>) {
  return movements.map((m) => {
    // "OTHER" non ha etichetta di proposito (CASH_MOVEMENT_TYPE_LABELS): è il
    // caso "normale" (spesa a pagamento immediato, stesso giorno) — stessa
    // convenzione della sezione "Movimenti di cassa" in app/movimenti.
    const typeLabel = CASH_MOVEMENT_TYPE_LABELS[m.type as CashMovementType] ?? "";
    return [
      formatCsvDate(cashMovementDate(m)),
      m.description ?? "",
      m.account.name,
      typeLabel,
      formatCsvAmount(Number(m.amount)),
      m.paymentSchedule?.installmentNo != null && m.paymentSchedule.paymentPlan.installmentsCount != null
        ? `${m.paymentSchedule.installmentNo}/${m.paymentSchedule.paymentPlan.installmentsCount}`
        : "",
      cashMovementInBudget(m),
    ];
  });
}

// "Tutto insieme": tutto quello che è stato inserito nel periodo, senza le
// righe doppie spesa+movimento di prima (che rendevano il file impossibile da
// sommare). Tre tipi di riga:
//   - Spesa:   ogni spesa con data d'acquisto nel periodo, importo intero. Se
//              a rate, anche la sua prima rata (numero, importo, pagata o no);
//   - Rata:    ogni altra rata con scadenza nel periodo — tipicamente di un
//              acquisto di un periodo precedente (es. rata 2 della
//              lavastoviglie) — con il totale dell'acquisto per riconoscerla;
//   - Entrata: ogni entrata del periodo (stipendio, rimborsi...).
// Gli addebiti carta NON hanno righe proprie: ogni acquisto con carta è già
// una riga Spesa alla sua data, che è quella dell'estratto conto della carta.
async function buildAllCsv(
  prisma: Context["prisma"],
  userId: string,
  period: FinancialPeriod,
  categoryColumns: (categoryId: string) => [string, string]
) {
  const inPeriod = { gte: period.start, lte: period.end };
  const [expenses, installments, incomes] = await Promise.all([
    prisma.expense.findMany({
      where: { userId, date: inPeriod, status: { not: "PLANNED" } },
      select: {
        id: true,
        date: true,
        description: true,
        categoryId: true,
        amount: true,
        notes: true,
        isRecurringCost: true,
        excludeFromBudget: true,
        paymentPlan: {
          select: {
            type: true,
            installmentsCount: true,
            account: { select: { name: true, excludeFromTotals: true } },
            schedules: {
              select: { id: true, installmentNo: true, amount: true, status: true },
              orderBy: { dueDate: "asc" },
              take: 1,
            },
          },
        },
      },
    }),
    prisma.paymentSchedule.findMany({
      where: {
        dueDate: inPeriod,
        paymentPlan: { type: "INSTALLMENTS", expense: { userId, status: { not: "PLANNED" } } },
      },
      select: {
        id: true,
        dueDate: true,
        installmentNo: true,
        amount: true,
        status: true,
        cashMovements: { select: { date: true }, take: 1 },
        paymentPlan: {
          select: {
            type: true,
            installmentsCount: true,
            account: { select: { name: true, excludeFromTotals: true } },
            expense: {
              select: {
                date: true,
                description: true,
                categoryId: true,
                amount: true,
                isRecurringCost: true,
                excludeFromBudget: true,
              },
            },
          },
        },
      },
    }),
    prisma.income.findMany({
      where: { userId, date: inPeriod },
      select: {
        date: true,
        source: true,
        amount: true,
        isRefund: true,
        notes: true,
        cashMovements: { select: { account: { select: { name: true } } }, take: 1 },
      },
    }),
  ]);

  const planLabel = (type: string) => PAYMENT_PLAN_TYPE_LABELS[type as PaymentPlanType] ?? type;
  const rataLabel = (no: number | null, count: number | null) => (no != null && count != null ? `${no}/${count}` : "");

  // La prima rata è già sulla riga della sua spesa: non ripeterla sotto.
  const shownOnExpenseRow = new Set<string>();

  const expenseEntries = expenses.map((e) => {
    const [category, subcategory] = categoryColumns(e.categoryId);
    const plan = e.paymentPlan;
    const first = plan?.type === "INSTALLMENTS" ? plan.schedules[0] : undefined;
    if (first) shownOnExpenseRow.add(first.id);
    return {
      date: e.date,
      cells: [
        "Spesa",
        formatCsvDate(e.date),
        e.description,
        category,
        subcategory,
        plan?.account.name ?? "",
        plan ? planLabel(plan.type) : "",
        formatCsvAmount(Number(e.amount)),
        first ? rataLabel(first.installmentNo, plan?.installmentsCount ?? null) : "",
        first ? formatCsvAmount(Number(first.amount)) : "",
        first ? formatCsvBoolean(first.status === "PAID") : "",
        formatCsvBoolean(e.isRecurringCost),
        inBudgetCell(e.excludeFromBudget, plan?.account.excludeFromTotals ?? false),
        e.notes ?? "",
      ],
    };
  });

  const installmentEntries = installments
    .filter((s) => !shownOnExpenseRow.has(s.id))
    .map((s) => {
      const plan = s.paymentPlan;
      const [category, subcategory] = categoryColumns(plan.expense.categoryId);
      // Pagata: la data vera dell'uscita; da pagare: la scadenza.
      const date = s.cashMovements[0]?.date ?? s.dueDate;
      return {
        date,
        cells: [
          "Rata",
          formatCsvDate(date),
          plan.expense.description,
          category,
          subcategory,
          plan.account.name,
          planLabel(plan.type),
          formatCsvAmount(Number(plan.expense.amount)),
          rataLabel(s.installmentNo, plan.installmentsCount),
          formatCsvAmount(Number(s.amount)),
          formatCsvBoolean(s.status === "PAID"),
          formatCsvBoolean(plan.expense.isRecurringCost),
          inBudgetCell(plan.expense.excludeFromBudget, plan.account.excludeFromTotals),
          `Acquisto del ${formatCsvDate(plan.expense.date)}`,
        ],
      };
    });

  const incomeEntries = incomes.map((i) => ({
    date: i.date,
    cells: [
      i.isRefund ? "Entrata (rimborso)" : "Entrata",
      formatCsvDate(i.date),
      i.source,
      "",
      "",
      i.cashMovements[0]?.account.name ?? "",
      "",
      formatCsvAmount(Number(i.amount)),
      "",
      "",
      "",
      "",
      "",
      i.notes ?? "",
    ],
  }));

  const rows = [...expenseEntries, ...installmentEntries, ...incomeEntries]
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .map((e) => e.cells);

  return toCsv(ALL_HEADER, rows);
}

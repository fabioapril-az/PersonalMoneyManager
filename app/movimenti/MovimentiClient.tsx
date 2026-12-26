"use client";

import { useState } from "react";
import { toast } from "sonner";
import { undoableDelete } from "../undoableDelete";
import { trpc } from "@/lib/trpc/client";
import { CASH_MOVEMENT_TYPE_LABELS } from "@/lib/domain/labels";
import type { CashMovementType } from "@/lib/domain/enums";
import { shiftPeriods, type FinancialPeriod } from "@/lib/domain/period";
import { groupByCalendarDay } from "@/lib/domain/dateGroups";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EditExpenseDialog, type EditableExpense } from "../EditExpenseDialog";
import { EditIncomeDialog, type EditableIncome } from "../EditIncomeDialog";
import { CollapsibleSection, IconChip } from "../listParts";
import { PeriodSwitcher, useSharedReferenceDate } from "../PeriodSwitcher";

// Spostato fuori dalla dashboard principale (troppa carne al fuoco lì,
// occupava spazio anche da chiuso) — resta tutto qui, solo un'altra pagina.
// Stessa convenzione di navigazione periodo di DashboardClient.tsx.
const dateFormatter = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", timeZone: "UTC" });
const currencyFormatter = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });

function formatAmount(value: unknown) {
  return currencyFormatter.format(Number(value));
}

type PlannedExpenseItem = {
  id: string;
  amount: unknown;
  categoryId: string;
  description: string;
  date: string | Date;
  notes: string | null;
  paymentPlan: { accountId: string; installmentsCount: number | null } | null;
  recurringTemplate: { accountId: string } | null;
  category: { icon: string | null; name: string };
};

// Occorrenze già generate da una ricorrenza (Netflix, mutuo, ecc. — PRD
// sezione 9) ma non ancora confermate: solo un promemoria, non contano nel
// Budget finché non vengono confermate (aprirle e salvarle, anche senza
// modifiche — vedi expense.update) o ignorate per questa volta. In cima alle
// altre sezioni: a differenza di quelle, richiedono un'azione dall'utente,
// non solo una consultazione.
function PlannedRecurringSection({ onEdit }: { onEdit: (expense: PlannedExpenseItem) => void }) {
  const utils = trpc.useUtils();
  const { data: planned, isLoading } = trpc.expense.listPlanned.useQuery();

  function dismiss(expense: PlannedExpenseItem) {
    undoableDelete({
      label: `«${expense.description}» per questa volta`,
      run: () => utils.client.expense.delete.mutate({ id: expense.id }),
      onDone: () => utils.expense.listPlanned.invalidate(),
      successMessage: "Occorrenza ignorata.",
      errorMessage: "Impossibile ignorare l'occorrenza.",
    });
  }

  if (isLoading || !planned || planned.length === 0) return null;

  return (
    <CollapsibleSection title="Ricorrenze da confermare" count={planned.length} tone="attention" defaultOpen>
      <div className="flex flex-col gap-2">
        {planned.map((expense) => (
          <Card key={expense.id} className="flex flex-row items-center justify-between gap-3 p-3">
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-3 text-left hover:opacity-70"
              onClick={() => onEdit(expense)}
            >
              <IconChip icon={expense.category.icon} tintKey={expense.description} />
              <div className="min-w-0">
                <p className="truncate text-sm text-ink-800 dark:text-ink-200">{expense.description}</p>
                <p className="truncate text-xs text-ink-600 dark:text-ink-400">
                  {expense.category.name} · {dateFormatter.format(new Date(expense.date))}
                </p>
              </div>
            </button>
            <div className="flex shrink-0 items-center gap-2">
              <span className="text-sm font-medium text-ink-950 dark:text-ink-50">{formatAmount(expense.amount)}</span>
              <Button size="sm" variant="outline" onClick={() => dismiss(expense)}>
                Ignora
              </Button>
            </div>
          </Card>
        ))}
        <p className="text-xs text-ink-600 dark:text-ink-400">
          Generate automaticamente da una ricorrenza — non contano nel Budget finché non le confermi (aprila per
          correggere l&apos;importo se serve, poi Conferma) o le ignori per questa volta.
        </p>
      </div>
    </CollapsibleSection>
  );
}

type CashMovementItem = {
  id: string;
  date: Date | string;
  amount: unknown;
  type: string;
  description: string | null;
  account: { name: string };
  transferGroupId: string | null;
  paymentSchedule: {
    installmentNo: number | null;
    paymentPlan: {
      type: string;
      installmentsCount: number | null;
      expense: { category: { icon: string | null } };
    };
  } | null;
};

type PendingScheduleItem = {
  id: string;
  dueDate: Date | string;
  amount: unknown;
  installmentNo: number | null;
  paymentPlan: {
    type: string;
    installmentsCount: number | null;
    account: { name: string };
    expense: { id: string; description: string; category: { icon: string | null } };
  };
};

// La descrizione/data è un bottone separato da "Segna pagato" (non l'intera
// Card, che non può contenere un <button> annidato in un altro) — apre la
// modifica della spesa a monte, utile perché può essere stata decisa in un
// periodo diverso da quello mostrato.
function PendingScheduleCard({
  schedule,
  onMarkPaid,
  onEdit,
  disabled,
}: {
  schedule: PendingScheduleItem;
  onMarkPaid: () => void;
  onEdit: () => void;
  disabled: boolean;
}) {
  return (
    <Card className="flex flex-row items-center justify-between gap-2 p-3">
      <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left hover:opacity-70" onClick={onEdit}>
        <IconChip icon={schedule.paymentPlan.expense.category.icon} tintKey={schedule.paymentPlan.expense.description} />
        <div className="min-w-0">
          <p className="truncate text-sm text-ink-800 dark:text-ink-200">
            {schedule.paymentPlan.expense.description}
            {schedule.paymentPlan.type === "INSTALLMENTS" &&
              ` · rata ${schedule.installmentNo}/${schedule.paymentPlan.installmentsCount}`}
          </p>
          <p className="truncate text-xs text-ink-600 dark:text-ink-400">
            {schedule.paymentPlan.account.name} · addebito {dateFormatter.format(new Date(schedule.dueDate))}
          </p>
        </div>
      </button>
      <div className="flex shrink-0 items-center gap-2">
        <span className="text-sm font-medium text-ink-950 dark:text-ink-50">{formatAmount(schedule.amount)}</span>
        <Button size="sm" variant="outline" disabled={disabled} onClick={onMarkPaid}>
          Segna pagato
        </Button>
      </div>
    </Card>
  );
}

// Due liste separate, non una sola "Impegni futuri": una rata resta a saldo
// manuale per scelta esplicita (potresti pagarla in anticipo, o scalare
// diversamente dall'addebito atteso), mentre un addebito carta di credito
// "semplice" avviene in banca in automatico alla data di fatturazione —
// quindi qui non compaiono più addebiti scaduti (settleOverdueCardCharges
// li salda da soli prima di questa query, vedi server/routers/paymentSchedule.ts),
// solo quelli futuri non ancora dovuti.
function PendingSchedulesSection({ onEditExpense }: { onEditExpense: (expenseId: string) => void }) {
  const utils = trpc.useUtils();
  const { data: pending, isLoading } = trpc.paymentSchedule.listPending.useQuery();

  const markPaid = trpc.paymentSchedule.markPaid.useMutation({
    onSuccess: () => {
      toast.success("Segnato come pagato.");
      utils.paymentSchedule.listPending.invalidate();
      utils.dashboard.summary.invalidate();
      utils.account.list.invalidate();
    },
    onError: (error) => toast.error(error.message || "Impossibile aggiornare la scadenza."),
  });

  if (isLoading || !pending) return null;

  const installments = pending.filter((s) => s.paymentPlan.type === "INSTALLMENTS");
  const cardCharges = pending.filter((s) => s.paymentPlan.type !== "INSTALLMENTS");
  // Le scadute richiedono un'azione, le future no: mescolate in un'unica
  // lista chiusa, le prime si perdevano tra decine di rate dei mesi a venire.
  const now = new Date();
  const overdueInstallments = installments.filter((s) => new Date(s.dueDate) <= now);
  const upcomingInstallments = installments.filter((s) => new Date(s.dueDate) > now);

  return (
    <>
      {overdueInstallments.length > 0 && (
        <CollapsibleSection title="Rate scadute da segnare pagate" count={overdueInstallments.length} tone="attention" defaultOpen>
          <div className="flex flex-col gap-2">
            {overdueInstallments.map((schedule) => (
              <PendingScheduleCard
                key={schedule.id}
                schedule={schedule}
                disabled={markPaid.isPending}
                onMarkPaid={() => markPaid.mutate({ id: schedule.id })}
                onEdit={() => onEditExpense(schedule.paymentPlan.expense.id)}
              />
            ))}
            <p className="text-xs text-ink-600 dark:text-ink-400">
              La data di addebito è già passata: se la rata è stata pagata, segnala pagata così il saldo del conto
              torna giusto. Nel Budget contano già comunque.
            </p>
          </div>
        </CollapsibleSection>
      )}
      {upcomingInstallments.length > 0 && (
        <CollapsibleSection title="Rate in corso" count={upcomingInstallments.length}>
          <div className="flex flex-col gap-2">
            {upcomingInstallments.map((schedule) => (
              <PendingScheduleCard
                key={schedule.id}
                schedule={schedule}
                disabled={markPaid.isPending}
                onMarkPaid={() => markPaid.mutate({ id: schedule.id })}
                onEdit={() => onEditExpense(schedule.paymentPlan.expense.id)}
              />
            ))}
            <p className="text-xs text-ink-600 dark:text-ink-400">
              Rate dei prossimi mesi, non ancora dovute — il pulsante serve solo se ne paghi una in anticipo.
            </p>
          </div>
        </CollapsibleSection>
      )}
      {cardCharges.length > 0 && (
        <CollapsibleSection title="Carta di credito in attesa" count={cardCharges.length}>
          <div className="flex flex-col gap-2">
            {cardCharges.map((schedule) => (
              <PendingScheduleCard
                key={schedule.id}
                schedule={schedule}
                disabled={markPaid.isPending}
                onMarkPaid={() => markPaid.mutate({ id: schedule.id })}
                onEdit={() => onEditExpense(schedule.paymentPlan.expense.id)}
              />
            ))}
            <p className="text-xs text-ink-600 dark:text-ink-400">
              Acquisti non ancora fatturati — verranno saldati da soli alla data di addebito, nessuna azione
              richiesta (il pulsante serve solo se sai già che è avvenuto prima del previsto).
            </p>
          </div>
        </CollapsibleSection>
      )}
    </>
  );
}

// "Cosa è successo davvero sui conti" (PRD Rule 5), distinta da "Spese e
// entrate" (le decisioni, Rule 4): una rata o un addebito carta pagati in
// questo periodo compaiono qui per data di CashMovement, anche se la spesa
// che li ha generati è stata decisa in un periodo precedente.
function CashMovementsSection({ movements }: { movements: CashMovementItem[] }) {
  const utils = trpc.useUtils();

  function deleteTransfer(transferGroupId: string, description: string | null) {
    undoableDelete({
      label: description ? `«${description}»` : "il trasferimento",
      run: () => utils.client.transfer.delete.mutate({ transferGroupId }),
      onDone: () => Promise.all([utils.dashboard.summary.invalidate(), utils.account.list.invalidate()]),
      successMessage: "Trasferimento eliminato.",
      errorMessage: "Impossibile eliminare il trasferimento.",
    });
  }

  if (movements.length === 0) return null;

  return (
    <CollapsibleSection title="Movimenti di cassa" count={movements.length}>
      <div className="flex flex-col gap-2">
        {movements.map((movement) => {
          const schedule = movement.paymentSchedule;
          const category = schedule?.paymentPlan.expense.category;
          const typeLabel = CASH_MOVEMENT_TYPE_LABELS[movement.type as CashMovementType];
          const isOutflow = Number(movement.amount) < 0;
          // Un'entrata/trasferimento non ha categoria — un'icona generica
          // regge il chip comunque, invece di lasciarlo vuoto.
          const icon = category?.icon ?? (movement.type === "INCOME" ? "💶" : movement.type === "TRANSFER" ? "🔁" : "💳");
          return (
            <Card key={movement.id} className="flex flex-row items-center justify-between gap-3 p-3">
              <div className="flex min-w-0 items-center gap-3">
                <IconChip icon={icon} tintKey={movement.description ?? movement.type} />
                <div className="min-w-0">
                  <p className="truncate text-sm text-ink-800 dark:text-ink-200">
                    {movement.description ?? "—"}
                    {schedule &&
                      schedule.paymentPlan.type === "INSTALLMENTS" &&
                      ` · rata ${schedule.installmentNo}/${schedule.paymentPlan.installmentsCount}`}
                  </p>
                  <p className="truncate text-xs text-ink-600 dark:text-ink-400">
                    {movement.account.name} · {dateFormatter.format(new Date(movement.date))}
                    {typeLabel ? ` · ${typeLabel}` : ""}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span
                  className={`text-sm font-medium ${
                    isOutflow ? "text-coral-600 dark:text-coral-400" : "text-teal-600 dark:text-teal-400"
                  }`}
                >
                  {formatAmount(movement.amount)}
                </span>
                {/* Solo i trasferimenti si eliminano da qui: le altre righe
                    derivano da una Expense/Income/rata che si gestisce dalla
                    sua sezione dedicata, non ha senso duplicare l'azione qui. */}
                {movement.transferGroupId && (
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => deleteTransfer(movement.transferGroupId!, movement.description)}
                  >
                    Elimina
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
        <p className="text-xs text-ink-600 dark:text-ink-400">
          Quello che è successo davvero sui conti in questo periodo — comprese rate e addebiti carta saldati ora,
          anche se decisi in un periodo precedente.
        </p>
      </div>
    </CollapsibleSection>
  );
}

export function MovimentiClient() {
  const utils = trpc.useUtils();
  const [referenceDate, setReferenceDate] = useSharedReferenceDate();
  const { data, isLoading } = trpc.dashboard.summary.useQuery({ referenceDate });
  const [editingExpense, setEditingExpense] = useState<EditableExpense | null>(null);
  const [editingIncome, setEditingIncome] = useState<EditableIncome | null>(null);

  // "Rate in corso"/"Carta di credito in attesa" possono riferirsi a una
  // spesa decisa in un periodo diverso da quello mostrato — periodExpenses
  // (scoped al periodo corrente) non basterebbe a trovarla.
  async function handleEditExpenseById(expenseId: string) {
    try {
      const expense = await utils.expense.getById.fetch({ id: expenseId });
      setEditingExpense(expense);
    } catch {
      toast.error("Impossibile trovare la spesa.");
    }
  }

  if (isLoading || !data) {
    return <p className="text-sm text-ink-600 dark:text-ink-400">Caricamento…</p>;
  }

  const { period, isCurrentPeriod, periodExpenses, periodIncomes, cashMovements } = data;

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

  const movements = [
    ...periodExpenses.map((e) => ({
      id: e.id,
      kind: "expense" as const,
      date: e.date,
      label: e.description,
      icon: e.category.icon,
      sublabel: [
        e.category.name,
        e.paymentPlan?.account.name,
        e.paymentPlan?.installmentsCount ? `${e.paymentPlan.installmentsCount} rate` : null,
        // Generata da una ricorrenza confermata (PRD sezione 9) — stesso
        // badge testuale usato in "Spese nel Budget" (DashboardClient.tsx).
        e.recurringTemplateId ? "🔁 Ricorrente" : null,
        // L'importo qui resta sempre quello pieno (Rule 4) — questo badge
        // spiega perché "Spese nel Budget" ne mostra invece solo una quota.
        e.budgetSpreadPeriods ? `spalmata su ${e.budgetSpreadPeriods} mesi` : null,
        // Spiega perché questa spesa non compare affatto in "Spese nel Budget".
        e.excludeFromBudget ? "🚫 Esclusa dal Budget" : null,
      ]
        .filter(Boolean)
        .join(" · "),
      amount: -Number(e.amount),
      raw: e,
    })),
    ...periodIncomes.map((i) => ({
      id: i.id,
      kind: "income" as const,
      date: i.date,
      label: i.source,
      icon: "💶",
      sublabel: [
        i.cashMovements[0]?.account.name ?? null,
        // Spiega perché questa entrata alza il Budget mensile del periodo
        // invece di essere solo liquidità in più — vedi il commento su
        // Income.isRefund in schema.prisma.
        i.isRefund ? "💰 Rimborso: alza il Budget" : null,
      ]
        .filter(Boolean)
        .join(" · "),
      amount: Number(i.amount),
      raw: i,
    })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  return (
    <div className="flex w-full max-w-2xl flex-col gap-8">
      <div className="flex flex-col gap-3">
        <h1 className="text-xl font-semibold text-ink-950 dark:text-ink-50">Movimenti</h1>
        <PeriodSwitcher
          start={new Date(period.start)}
          end={new Date(period.end)}
          isCurrent={isCurrentPeriod}
          onPrevious={goToPreviousPeriod}
          onNext={goToNextPeriod}
          onToday={goToCurrentPeriod}
        />
      </div>

      <PlannedRecurringSection onEdit={setEditingExpense} />

      <PendingSchedulesSection onEditExpense={handleEditExpenseById} />

      <CashMovementsSection movements={cashMovements} />

      <CollapsibleSection title="Spese e entrate" count={movements.length} defaultOpen>
        <div className="flex flex-col gap-3">
          {movements.length === 0 && (
            <p className="text-sm text-ink-600 dark:text-ink-400">Nessun movimento in questo periodo.</p>
          )}
          {groupByCalendarDay(movements, (m) => m.date).map((group) => {
            // Solo le spese, non il netto con le entrate: "quanto ho speso
            // quel giorno" non deve sembrare più basso solo perché lo stesso
            // giorno è arrivato anche uno stipendio.
            const daySpent = group.items
              .filter((m) => m.kind === "expense")
              .reduce((sum, m) => sum + -m.amount, 0);
            return (
              <div key={group.key} className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between">
                  <p className="text-xs font-medium uppercase tracking-wide text-ink-600 dark:text-ink-400">
                    {group.label ?? dateFormatter.format(group.date)}
                  </p>
                  {daySpent > 0 && (
                    <p className="text-xs font-medium text-ink-600 dark:text-ink-400">speso {formatAmount(daySpent)}</p>
                  )}
                </div>
                {group.items.map((movement) => (
                  <button
                    key={movement.id}
                    type="button"
                    className="w-full text-left"
                    onClick={() =>
                      movement.kind === "expense" ? setEditingExpense(movement.raw) : setEditingIncome(movement.raw)
                    }
                  >
                    <Card className="flex flex-row items-center justify-between gap-3 p-3 transition-colors hover:bg-ink-100 dark:hover:bg-ink-800">
                      <div className="flex min-w-0 items-center gap-3">
                        <IconChip icon={movement.icon} tintKey={movement.label} />
                        <div className="min-w-0">
                          <p className="truncate text-sm text-ink-800 dark:text-ink-200">{movement.label}</p>
                          {movement.sublabel && (
                            <p className="truncate text-xs text-ink-600 dark:text-ink-400">{movement.sublabel}</p>
                          )}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 text-sm font-medium ${
                          movement.amount < 0 ? "text-coral-600 dark:text-coral-400" : "text-teal-600 dark:text-teal-400"
                        }`}
                      >
                        {formatAmount(movement.amount)}
                      </span>
                    </Card>
                  </button>
                ))}
              </div>
            );
          })}
          <p className="text-xs text-ink-600 dark:text-ink-400">
            Spese ed entrate che hai registrato in questo periodo, alla loro data. Tocca una riga per modificarla o eliminarla.
          </p>
        </div>
      </CollapsibleSection>

      <EditExpenseDialog
        key={editingExpense?.id ?? "none"}
        expense={editingExpense}
        open={editingExpense !== null}
        onOpenChange={(open) => !open && setEditingExpense(null)}
        // Nessuna spesa già confermata ha mai paymentPlan null (createExpenseChain
        // lo crea sempre insieme all'Expense) — è null solo per un'occorrenza
        // ricorrente ancora "da confermare" (PlannedRecurringSection sopra):
        // stesso dialog, solo titolo/pulsante diversi per riflettere l'azione.
        {...(editingExpense?.paymentPlan == null
          ? { title: "Conferma ricorrenza", submitLabel: "Conferma" }
          : {})}
      />
      <EditIncomeDialog
        key={editingIncome?.id ?? "none"}
        income={editingIncome}
        open={editingIncome !== null}
        onOpenChange={(open) => !open && setEditingIncome(null)}
      />
    </div>
  );
}

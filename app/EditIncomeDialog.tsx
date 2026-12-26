"use client";

import { useState } from "react";
import { toast } from "sonner";
import { undoableDelete } from "./undoableDelete";
import { trpc } from "@/lib/trpc/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { toDateInputValue } from "@/lib/domain/dateInput";

export type EditableIncome = {
  id: string;
  amount: unknown;
  source: string;
  date: string | Date;
  notes: string | null;
  isRefund?: boolean;
  cashMovements: { accountId: string }[];
};

export function EditIncomeDialog({
  income,
  open,
  onOpenChange,
}: {
  income: EditableIncome | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const utils = trpc.useUtils();
  const { data: accounts } = trpc.account.list.useQuery();

  // Niente useEffect: vedi il commento in EditExpenseDialog.tsx — il
  // genitore rimonta questo componente con `key={income.id}` quando cambia
  // il movimento selezionato, quindi lo stato iniziale calcolato qui è
  // sempre già quello giusto.
  const [amount, setAmount] = useState(() => (income ? String(Number(income.amount)) : ""));
  const [source, setSource] = useState(() => income?.source ?? "");
  const [accountId, setAccountId] = useState(() => income?.cashMovements[0]?.accountId ?? "");
  const [date, setDate] = useState(() => (income ? toDateInputValue(income.date) : ""));
  const [notes, setNotes] = useState(() => income?.notes ?? "");
  const [isRefund, setIsRefund] = useState(() => income?.isRefund ?? false);

  const activeAccounts = accounts?.filter((a) => !a.archived) ?? [];
  // Base UI's <Select> non deduce l'etichetta dal <SelectItem> selezionato
  // — senza questa mappa, <SelectValue> mostra l'id grezzo invece del testo.
  const accountItems = Object.fromEntries(activeAccounts.map((a) => [a.id, a.name]));

  function invalidateAndClose() {
    utils.dashboard.summary.invalidate();
    utils.account.list.invalidate();
    onOpenChange(false);
  }

  const updateIncome = trpc.income.update.useMutation({
    onSuccess: () => {
      toast.success("Entrata aggiornata.");
      invalidateAndClose();
    },
    onError: (error) => toast.error(error.message || "Impossibile aggiornare l'entrata."),
  });

  function handleDelete() {
    if (!income) return;
    const id = income.id;
    onOpenChange(false);
    undoableDelete({
      label: `«${income.source}»`,
      run: () => utils.client.income.delete.mutate({ id }),
      onDone: () => utils.invalidate(),
      successMessage: "Entrata eliminata.",
      errorMessage: "Impossibile eliminare l'entrata.",
    });
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!income) return;

    const parsedAmount = Number(amount.replace(",", "."));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      toast.error("Importo non valido.");
      return;
    }
    if (!accountId) {
      toast.error("Seleziona un conto.");
      return;
    }

    updateIncome.mutate({
      id: income.id,
      amount: parsedAmount,
      source,
      accountId,
      date: new Date(date),
      notes: notes || undefined,
      isRefund,
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Modifica entrata</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-income-amount">Importo (€)</Label>
            <Input id="edit-income-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-income-source">Provenienza</Label>
            <Input id="edit-income-source" value={source} onChange={(e) => setSource(e.target.value)} required />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-income-account">Conto di accredito</Label>
            <Select items={accountItems} value={accountId} onValueChange={(value) => setAccountId(value ?? "")}>
              <SelectTrigger id="edit-income-account" className="w-full">
                <SelectValue placeholder="Seleziona conto" />
              </SelectTrigger>
              <SelectContent>
                {activeAccounts.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-income-date">Data</Label>
            <Input id="edit-income-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-income-notes">Note (opzionale)</Label>
            <Input id="edit-income-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div className="group/field flex items-center gap-2">
            <Checkbox
              id="edit-income-refund-toggle"
              checked={isRefund}
              onCheckedChange={(checked) => setIsRefund(checked === true)}
            />
            <Label htmlFor="edit-income-refund-toggle" className="font-normal">
              Rimborso
            </Label>
          </div>
          {isRefund && (
            <p className="text-xs text-ink-600 dark:text-ink-400">
              Alza il Budget mensile di questo importo per il periodo in cui cade questa data.
            </p>
          )}
          <DialogFooter>
            <Button type="submit" disabled={updateIncome.isPending}>
              {updateIncome.isPending ? "Salvataggio…" : "Salva"}
            </Button>
            <Button type="button" variant="destructive" className="mb-3 sm:mr-auto sm:mb-0" onClick={handleDelete}>
              Elimina
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

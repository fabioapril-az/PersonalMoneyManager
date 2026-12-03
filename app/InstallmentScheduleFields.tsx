"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { defaultInstallmentRows, installmentsMatchTotal } from "@/lib/domain/installments";

const currencyFormatter = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });

// Importi come stringhe: l'utente digita "46,59" e un number perderebbe la
// virgola a metà digitazione.
export type InstallmentDraft = { dueDate: string; amount: string };

function parseAmount(value: string) {
  return Number(value.replace(",", "."));
}

export function buildDefaultDrafts(date: string, total: number, count: number): InstallmentDraft[] {
  const safeTotal = Number.isFinite(total) && total > 0 ? total : 0;
  return defaultInstallmentRows(date, safeTotal, count).map((r) => ({
    dueDate: r.dueDate,
    amount: String(r.amount).replace(".", ","),
  }));
}

/** Converte l'elenco per la mutation, o restituisce il messaggio d'errore da mostrare. */
export function parseInstallmentDrafts(
  drafts: InstallmentDraft[],
  total: number,
  count: number
): { dueDate: Date; amount: number }[] | string {
  if (drafts.length !== count) return `L'elenco ha ${drafts.length} rate ma ne hai indicate ${count}: premi “Ricalcola”.`;
  const rows = drafts.map((d) => ({ dueDate: new Date(d.dueDate), amount: parseAmount(d.amount) }));
  if (rows.some((r) => Number.isNaN(r.dueDate.getTime()))) return "Ogni rata deve avere una data.";
  if (rows.some((r) => !Number.isFinite(r.amount) || r.amount <= 0)) return "Ogni rata deve avere un importo maggiore di zero.";
  if (!installmentsMatchTotal(total, rows.map((r) => r.amount))) {
    return "La somma delle rate deve essere uguale all'importo della spesa.";
  }
  if (rows.some((r, i) => i > 0 && r.dueDate < rows[i - 1].dueDate)) return "Le date delle rate devono essere in ordine.";
  return rows;
}

export function InstallmentScheduleFields({
  idPrefix,
  total,
  count,
  date,
  drafts,
  onDraftsChange,
}: {
  idPrefix: string;
  total: number;
  count: number;
  date: string;
  /** null = piano standard (rate uguali, stesso giorno ogni mese). */
  drafts: InstallmentDraft[] | null;
  onDraftsChange: (drafts: InstallmentDraft[] | null) => void;
}) {
  const canBuild = Number.isInteger(count) && count >= 2 && count <= 60 && date !== "";
  const sum = drafts?.reduce((s, d) => s + (Number.isFinite(parseAmount(d.amount)) ? parseAmount(d.amount) : 0), 0) ?? 0;
  const sumMatches = drafts != null && installmentsMatchTotal(total, drafts.map((d) => parseAmount(d.amount) || 0));

  function updateDraft(index: number, patch: Partial<InstallmentDraft>) {
    if (!drafts) return;
    onDraftsChange(drafts.map((d, i) => (i === index ? { ...d, ...patch } : d)));
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <Checkbox
          id={`${idPrefix}-custom-installments-toggle`}
          checked={drafts != null}
          disabled={!canBuild}
          onCheckedChange={(checked) => onDraftsChange(checked === true ? buildDefaultDrafts(date, total, count) : null)}
        />
        <Label htmlFor={`${idPrefix}-custom-installments-toggle`} className="font-normal">
          Importi o date diversi per ogni rata
        </Label>
      </div>

      {drafts && (
        <div className="flex flex-col gap-2 rounded-lg border border-ink-200 p-3 dark:border-ink-800">
          <div className="flex flex-col gap-1.5">
            {drafts.map((draft, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="w-7 shrink-0 text-right text-xs tabular-nums text-ink-500 dark:text-ink-400">{i + 1}.</span>
                <Input
                  type="date"
                  aria-label={`Data rata ${i + 1}`}
                  value={draft.dueDate}
                  onChange={(e) => updateDraft(i, { dueDate: e.target.value })}
                  className="min-w-0 flex-1"
                />
                <Input
                  inputMode="decimal"
                  aria-label={`Importo rata ${i + 1}`}
                  value={draft.amount}
                  onChange={(e) => updateDraft(i, { amount: e.target.value })}
                  className="w-24 shrink-0 text-right tabular-nums"
                />
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className={sumMatches ? "text-ink-500 dark:text-ink-400" : "text-coral-600 dark:text-coral-400"}>
              Somma rate {currencyFormatter.format(sum)} su {currencyFormatter.format(Number.isFinite(total) ? total : 0)}
            </span>
            <button
              type="button"
              className="text-teal-600 hover:underline disabled:opacity-50 dark:text-teal-400"
              disabled={!canBuild}
              onClick={() => onDraftsChange(buildDefaultDrafts(date, total, count))}
            >
              Ricalcola
            </button>
          </div>
          {drafts.length !== count && (
            <p className="text-xs text-coral-600 dark:text-coral-400">
              Hai cambiato il numero di rate: premi “Ricalcola” per rigenerare l&apos;elenco.
            </p>
          )}
          <p className="text-xs text-ink-500 dark:text-ink-400">
            Copia date e importi dal piano del venditore. La 1ª rata risulta pagata alla sua data, le altre restano
            in attesa.
          </p>
        </div>
      )}
    </div>
  );
}

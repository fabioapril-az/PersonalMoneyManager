/**
 * Rate (PRD sezione 7): "qualunque spesa può essere rateizzata", su
 * qualunque conto — indipendente dalla logica delle carte di credito
 * (lib/domain/creditCard.ts). Se una spesa è a rate, quella logica prevale:
 * niente scadenza al ciclo estratto conto, solo scadenze mensili a partire
 * dalla data d'acquisto.
 */

/**
 * Data della rata N (1-based) di un piano che parte da purchaseDate, una al
 * mese, stesso giorno del mese di partenza — clampata se il mese di
 * destinazione ha meno giorni (stessa logica di computeCardStatementDate).
 * La rata 1 cade lo stesso giorno dell'acquisto (pagata subito).
 */
export function computeInstallmentDueDate(purchaseDate: Date, installmentNo: number): Date {
  const year = purchaseDate.getFullYear();
  const targetMonth = purchaseDate.getMonth() + (installmentNo - 1);
  const day = purchaseDate.getDate();

  const lastDayOfTargetMonth = new Date(year, targetMonth + 1, 0).getDate();
  return new Date(year, targetMonth, Math.min(day, lastDayOfTargetMonth));
}

/**
 * Divide un importo totale in `count` rate arrotondate ai centesimi. Il
 * resto (al massimo `count - 1` centesimi) va sull'ultima rata — mai perso,
 * mai duplicato, la somma delle rate è sempre esattamente l'importo totale.
 */
export function splitIntoInstallments(totalAmount: number, count: number): number[] {
  const totalCents = Math.round(totalAmount * 100);
  const baseCents = Math.floor(totalCents / count);
  const amounts = Array.from({ length: count }, () => baseCents);
  amounts[count - 1] += totalCents - baseCents * count;
  return amounts.map((cents) => cents / 100);
}

/** Confronto al centesimo: in virgola mobile 46.59 * 10 + ... non torna mai esatto. */
export function installmentsMatchTotal(totalAmount: number, amounts: number[]): boolean {
  const sumCents = amounts.reduce((sum, a) => sum + Math.round(a * 100), 0);
  return sumCents === Math.round(totalAmount * 100);
}

export type InstallmentRow = { dueDate: string; amount: number };

/**
 * Il piano "standard" (importi uguali, stesso giorno ogni mese) come elenco
 * modificabile, a partire dal valore di un <input type="date">. Stessa
 * regola di computeInstallmentDueDate, ma su date "YYYY-MM-DD" in UTC: nel
 * browser computeInstallmentDueDate leggerebbe il fuso locale e sposterebbe
 * le date di un giorno.
 */
export function defaultInstallmentRows(purchaseDateInput: string, totalAmount: number, count: number): InstallmentRow[] {
  const [year, month, day] = purchaseDateInput.split("-").map(Number);
  const amounts = splitIntoInstallments(totalAmount, count);
  return amounts.map((amount, i) => {
    const lastDayOfTargetMonth = new Date(Date.UTC(year, month - 1 + i + 1, 0)).getUTCDate();
    const due = new Date(Date.UTC(year, month - 1 + i, Math.min(day, lastDayOfTargetMonth)));
    return { dueDate: due.toISOString().slice(0, 10), amount };
  });
}

import { describe, expect, it } from "vitest";
import {
  computeInstallmentDueDate,
  defaultInstallmentRows,
  installmentsMatchTotal,
  splitIntoInstallments,
} from "./installments";

describe("installmentsMatchTotal", () => {
  it("accetta un piano a importi diversi che somma esattamente al totale (piano Amazon reale)", () => {
    const amounts = [51.49, ...Array(10).fill(46.59), 46.51];
    expect(installmentsMatchTotal(563.9, amounts)).toBe(true);
  });

  it("rifiuta un piano che differisce anche di un solo centesimo", () => {
    const amounts = [51.49, ...Array(10).fill(46.59), 46.5];
    expect(installmentsMatchTotal(563.9, amounts)).toBe(false);
  });
});

describe("defaultInstallmentRows", () => {
  it("parte dalla data d'acquisto, stesso giorno ogni mese, importi del piano standard", () => {
    expect(defaultInstallmentRows("2026-12-03", 300, 3)).toEqual([
      { dueDate: "2026-12-03", amount: 100 },
      { dueDate: "2027-01-03", amount: 100 },
      { dueDate: "2027-02-03", amount: 100 },
    ]);
  });

  it("riporta al fine mese più corto, come computeInstallmentDueDate", () => {
    expect(defaultInstallmentRows("2026-01-31", 200, 2).map((r) => r.dueDate)).toEqual(["2026-01-31", "2026-02-28"]);
  });
});

describe("computeInstallmentDueDate", () => {
  it("installment 1 falls on the purchase date itself", () => {
    const date = computeInstallmentDueDate(new Date(2026, 8, 5), 1); // 5 Sep 2026
    expect(date).toEqual(new Date(2026, 8, 5));
  });

  it("each subsequent installment is one month later, same day", () => {
    const date = computeInstallmentDueDate(new Date(2026, 8, 5), 3); // 5 Sep 2026, rata 3
    expect(date).toEqual(new Date(2026, 10, 5)); // 5 Nov 2026
  });

  it("rolls the year over", () => {
    const date = computeInstallmentDueDate(new Date(2026, 11, 20), 2); // 20 Dec 2026, rata 2
    expect(date).toEqual(new Date(2027, 0, 20));
  });

  it("clamps to the last day of a shorter target month", () => {
    // Acquisto 31 gennaio, rata 2 -> target febbraio (28 giorni, 2026 non bisestile)
    const date = computeInstallmentDueDate(new Date(2026, 0, 31), 2);
    expect(date).toEqual(new Date(2026, 1, 28));
  });
});

describe("splitIntoInstallments", () => {
  it("divides evenly when possible", () => {
    expect(splitIntoInstallments(900, 3)).toEqual([300, 300, 300]);
  });

  it("puts the rounding remainder on the last installment", () => {
    const amounts = splitIntoInstallments(100, 3);
    expect(amounts).toEqual([33.33, 33.33, 33.34]);
    expect(amounts.reduce((sum, a) => sum + a, 0)).toBeCloseTo(100, 2);
  });

  it("handles a single installment (edge case, should behave like no split)", () => {
    expect(splitIntoInstallments(150.5, 1)).toEqual([150.5]);
  });
});

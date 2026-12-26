"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

// Pezzi condivisi dalle liste di Home, Movimenti e dettaglio conto — prima
// erano copiati in ogni file, e le copie avevano già cominciato a divergere.

// Tavolozza pastello per il chip dietro l'icona di categoria: stessa tinta per
// la stessa chiave ogni volta, via hash deterministico. Nel tema scuro la
// tinta è mescolata col trasparente (--chip-alpha in globals.css): i pastelli
// pieni brillavano troppo sulle card scure.
const CHIP_TINTS = ["#ffe4da", "#d7edff", "#ece3ff", "#d9f5ec", "#fff2cf", "#ffe0ec", "#e3f0d9"];
function chipTint(key: string): string {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return CHIP_TINTS[hash % CHIP_TINTS.length];
}

export function IconChip({ icon, tintKey }: { icon: string | null; tintKey: string }) {
  if (!icon) return null;
  return (
    <span
      aria-hidden
      className="flex size-9 shrink-0 items-center justify-center rounded-lg text-base"
      style={{ backgroundColor: `color-mix(in srgb, ${chipTint(tintKey)} var(--chip-alpha), transparent)` }}
    >
      {icon}
    </span>
  );
}

// Riquadro apri/chiudi, stile bottone (bordo, ombra, sfondo) così si legge
// subito come interattivo. Il conteggio sta in un badge a parte invece che
// tra parentesi nel titolo: si scorre l'elenco delle sezioni leggendo solo i
// numeri.
export function CollapsibleSection({
  title,
  count,
  tone = "neutral",
  defaultOpen = false,
  children,
}: {
  title: string;
  count?: number;
  // "attention": sezioni che chiedono un'azione (rate scadute, ricorrenze da
  // confermare) — badge in ambra invece che neutro.
  tone?: "neutral" | "attention";
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-ink-200 bg-white px-4 py-3 text-left shadow-sm transition-colors hover:bg-ink-50 dark:border-ink-800 dark:bg-ink-900 dark:hover:bg-ink-800"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-sm font-medium text-ink-800 dark:text-ink-100">{title}</h2>
          {count != null && (
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${
                tone === "attention"
                  ? "bg-amber-400/25 text-amber-700 dark:bg-amber-400/15 dark:text-amber-400"
                  : "bg-ink-100 text-ink-700 dark:bg-ink-800 dark:text-ink-300"
              }`}
            >
              {count}
            </span>
          )}
        </span>
        <ChevronDown
          aria-hidden
          className={`size-4 shrink-0 text-teal-600 transition-transform dark:text-teal-400 ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && children}
    </section>
  );
}

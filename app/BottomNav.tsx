"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NewExpenseDialog } from "./NewExpenseDialog";
import { Home, Receipt, Target, PieChart, MoreHorizontal, Plus, Landmark, Tag, User, Repeat, Trash2, ShieldCheck, Download } from "lucide-react";

// Sostituisce la fila di link testuali in alto (6 voci, affollava la testata
// soprattutto su telefono, dove questa app si usa di più) — barra fissa in
// basso, stile app mobile, sempre a portata di pollice. Le 4 destinazioni
// quotidiane restano sempre visibili; il resto (Conti/Categorie/Profilo/Esci)
// è dietro "Più", aperto al tocco invece di occupare spazio permanente.
const TABS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/movimenti", label: "Movimenti", icon: Receipt },
  { href: "/budget", label: "Budget", icon: Target },
  { href: "/report", label: "Report", icon: PieChart },
];

const MORE_LINKS = [
  { href: "/conti", label: "Conti", icon: Landmark },
  { href: "/categorie", label: "Categorie", icon: Tag },
  { href: "/ricorrenze", label: "Ricorrenze", icon: Repeat },
  { href: "/esporta", label: "Esporta", icon: Download },
  { href: "/eliminazioni", label: "Eliminazioni", icon: Trash2 },
  { href: "/accessi", label: "Accessi", icon: ShieldCheck },
  { href: "/profilo", label: "Profilo", icon: User },
];

// logoutSlot: LogoutButton (app/logout-button.tsx) è un Server Component che
// usa una server action — un Client Component come questo non può
// importarlo/renderizzarlo direttamente, va passato già pronto da chi chiama
// (ogni page.tsx, che è un Server Component).
export function BottomNav({ logoutSlot }: { logoutSlot: React.ReactNode }) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const moreActive = MORE_LINKS.some(({ href }) => pathname.startsWith(href));

  // Esc chiude il menu e riporta il focus su "Più"; all'apertura il focus va
  // sulla prima voce — comportamento da menu vero, non da div che compare.
  useEffect(() => {
    if (!moreOpen) return;
    menuRef.current?.querySelector<HTMLElement>("a, button")?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMoreOpen(false);
        moreButtonRef.current?.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [moreOpen]);

  const tabClass = (active: boolean) =>
    `flex h-full flex-1 flex-col items-center justify-center gap-0.5 text-[0.7rem] font-medium ${
      active ? "text-teal-600 dark:text-teal-400" : "text-ink-600 dark:text-ink-400"
    }`;

  // Home, Movimenti | + | Budget, Report, Più — il "+" al centro, sotto il
  // pollice: registrare una spesa è il gesto più frequente dell'app.
  const renderTab = ({ href, label, icon: Icon }: (typeof TABS)[number]) => {
    const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
    return (
      <Link key={href} href={href} aria-current={active ? "page" : undefined} className={tabClass(active)}>
        <Icon className="size-5" aria-hidden />
        {label}
      </Link>
    );
  };

  return (
    <>
      {moreOpen && (
        <>
          <button
            type="button"
            aria-label="Chiudi menu"
            tabIndex={-1}
            className="fixed inset-0 z-40 bg-ink-950/30"
            onClick={() => setMoreOpen(false)}
          />
          <div
            ref={menuRef}
            id="more-menu"
            role="menu"
            aria-label="Altre sezioni"
            className="fixed inset-x-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-xs flex-col overflow-hidden rounded-xl border border-ink-200 bg-white shadow-lg dark:border-ink-800 dark:bg-ink-900"
          >
            {MORE_LINKS.map(({ href, label, icon: Icon }) => {
              const active = pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  role="menuitem"
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMoreOpen(false)}
                  className={`flex min-h-12 items-center gap-3 border-b border-ink-100 px-4 text-sm last:border-b-0 hover:bg-ink-50 focus-visible:bg-ink-50 focus-visible:outline-none dark:border-ink-800 dark:hover:bg-ink-800 dark:focus-visible:bg-ink-800 ${
                    active ? "font-semibold text-teal-600 dark:text-teal-400" : "text-ink-800 dark:text-ink-100"
                  }`}
                >
                  <Icon className="size-4 text-teal-600 dark:text-teal-400" aria-hidden />
                  {label}
                </Link>
              );
            })}
            <div className="p-2">{logoutSlot}</div>
          </div>
        </>
      )}

      <nav
        aria-label="Navigazione principale"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-ink-800 dark:bg-ink-900"
      >
        <div className={`mx-auto flex ${NAV_HEIGHT_CLASS} max-w-2xl items-center justify-between px-1`}>
          {TABS.slice(0, 2).map(renderTab)}
          <div className="flex flex-1 items-center justify-center">
            <NewExpenseDialog
              trigger={
                <button
                  type="button"
                  aria-label="Registra una spesa"
                  className="flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md shadow-ink-950/20 transition-transform outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-95"
                >
                  <Plus className="size-6" aria-hidden />
                </button>
              }
            />
          </div>
          {TABS.slice(2).map(renderTab)}
          <button
            ref={moreButtonRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={moreOpen}
            aria-controls="more-menu"
            onClick={() => setMoreOpen((v) => !v)}
            className={tabClass(moreOpen || moreActive)}
          >
            <MoreHorizontal className="size-5" aria-hidden />
            Più
          </button>
        </div>
      </nav>
    </>
  );
}

// Altezza fissa (non più determinata dal contenuto interno: icona + testo +
// padding) apposta per poterla riservare altrove con un elemento invisibile
// della stessa dimensione — vedi BottomNavSpacer sotto. Necessario solo nelle
// pagine con layout ad altezza fissa (oggi solo la dashboard, vedi
// app/page.tsx): essendo "fixed", questa barra non toglie mai spazio da sola
// a un antenato flex, quindi senza uno spacer lo scroll interno della pagina
// si estenderebbe anche dietro alla barra (bug visto: la scrollbar “continua”
// sotto il bordo).
const NAV_HEIGHT_CLASS = "h-16";

export function BottomNavSpacer() {
  // Stessa struttura della <nav> reale (padding esterno per la safe-area,
  // altezza fissa dentro) — non un solo div con entrambe le classi: con
  // box-sizing border-box l'altezza fissa "assorbirebbe" il padding invece
  // di aggiungerlo, risultando più basso della barra vera.
  return (
    <div aria-hidden className="shrink-0 pb-[env(safe-area-inset-bottom)]">
      <div className={NAV_HEIGHT_CLASS} />
    </div>
  );
}

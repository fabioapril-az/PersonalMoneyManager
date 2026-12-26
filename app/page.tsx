import { LogoutButton } from "./logout-button";
import { BottomNav, BottomNavSpacer } from "./BottomNav";
import { DashboardClient } from "./DashboardClient";

// L'email dell'utente non sta più in testata (occupava la posizione più
// visibile della Home per un dato che non serve mai): è in "Profilo".
export default function Home() {
  // h-dvh + overflow-hidden: la pagina in sé non scorre più — è
  // DashboardClient che divide altezza fissa (intestazione) e area con
  // scroll proprio (il resto), non un position: sticky che comunque si
  // sposta finché non raggiunge il margine.
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-ink-50 dark:bg-ink-950">
      <main className="flex min-h-0 flex-1 flex-col items-center px-4 pt-4 sm:px-6 sm:pt-8">
        <DashboardClient />
      </main>
      {/* Riserva davvero lo spazio della barra fissa sotto, così <main> (e lo
          scroll interno di DashboardClient) calcola l'altezza giusta invece
          di estendersi anche dietro alla barra — vedi il commento su
          BottomNavSpacer. */}
      <BottomNavSpacer />
      <BottomNav logoutSlot={<LogoutButton />} />
    </div>
  );
}

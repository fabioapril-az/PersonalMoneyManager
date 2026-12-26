import { toast } from "sonner";

// Ogni eliminazione dell'app passa da qui: niente più "un tocco e il dato è
// perso". L'eliminazione vera parte solo dopo UNDO_MS — fino ad allora la
// notifica mostra "Annulla", e toccarlo non manda nulla al server.
//
// Rinvio lato client invece di un ripristino lato server: le cancellazioni
// toccano piani, rate, movimenti e saldi dei conti a cascata, e ricostruirli
// sarebbe molto più fragile che semplicemente non cancellarli ancora. Se
// l'app viene chiusa entro i 5 secondi il dato resta: è la direzione sicura.
//
// `run` deve usare il client tRPC "vanilla" (utils.client...), non un
// useMutation: chi chiama spesso è un dialog che si chiude (e si smonta)
// subito dopo il tocco su "Elimina", prima che i 5 secondi siano passati.
const UNDO_MS = 5000;

export function undoableDelete({
  label,
  run,
  successMessage,
  errorMessage,
  onDone,
}: {
  label: string;
  run: () => Promise<unknown>;
  successMessage: string;
  errorMessage: string;
  onDone?: () => void | Promise<unknown>;
}) {
  let settled = false;
  const commit = async () => {
    if (settled) return;
    settled = true;
    try {
      await run();
      await onDone?.();
      toast.success(successMessage);
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : errorMessage);
    }
  };
  toast(`Elimino ${label}…`, {
    duration: UNDO_MS,
    action: {
      label: "Annulla",
      onClick: () => {
        settled = true;
        toast("Eliminazione annullata.");
      },
    },
    // Chiusura automatica o notifica scartata con lo swipe = conferma.
    onAutoClose: () => void commit(),
    onDismiss: () => void commit(),
  });
}

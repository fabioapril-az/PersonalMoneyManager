import { LogoutButton } from "../logout-button";
import { BottomNav } from "../BottomNav";
import { CategoriesManager } from "./CategoriesManager";

export default function CategoriePage() {
  return (
    <div className="flex flex-1 flex-col items-center gap-6 bg-ink-50 px-4 pt-6 pb-28 sm:px-6 sm:pt-10 dark:bg-ink-950">
      <CategoriesManager />
      <BottomNav logoutSlot={<LogoutButton />} />
    </div>
  );
}

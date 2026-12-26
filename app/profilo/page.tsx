import { auth } from "@/auth";
import { LogoutButton } from "../logout-button";
import { BottomNav } from "../BottomNav";
import { ChangePasswordForm } from "./ChangePasswordForm";
import { TwoFactorSetup } from "./TwoFactorSetup";
import { SecurityNotifications } from "./SecurityNotifications";

export default async function ProfiloPage() {
  const session = await auth();

  return (
    <div className="flex flex-1 flex-col items-center gap-6 bg-ink-50 px-4 pt-6 pb-28 sm:px-6 sm:pt-10 dark:bg-ink-950">
      <div className="flex w-full max-w-sm flex-col gap-1">
        <h1 className="text-xl font-semibold text-ink-950 dark:text-ink-50">Profilo</h1>
        <p className="text-sm text-ink-600 dark:text-ink-400">{session?.user?.email}</p>
      </div>
      <ChangePasswordForm />
      <TwoFactorSetup />
      <SecurityNotifications />
      <BottomNav logoutSlot={<LogoutButton />} />
    </div>
  );
}

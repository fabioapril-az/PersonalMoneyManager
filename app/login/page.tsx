import { LoginForm } from "./LoginForm";

export default function LoginPage() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 bg-ink-50 px-4 py-16 dark:bg-ink-950">
      <div className="flex flex-col items-center gap-3 text-center">
        {/* /apple-icon è l'icona dell'app generata da app/apple-icon.tsx,
            servita senza login (vedi il matcher in proxy.ts). */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/apple-icon" alt="" width={56} height={56} className="size-14 rounded-2xl" />
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold text-ink-950 dark:text-ink-50">Money Manager</h1>
          <p className="text-sm text-ink-600 dark:text-ink-400">Quanto hai speso, dove, e quanto puoi ancora spendere.</p>
        </div>
      </div>
      <div className="w-full max-w-sm rounded-xl border border-ink-200 bg-white p-5 shadow-sm dark:border-ink-800 dark:bg-ink-900">
        <LoginForm />
      </div>
    </div>
  );
}

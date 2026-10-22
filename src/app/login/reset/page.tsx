import { ResetForm } from "./reset-form";

export default function ResetPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-col gap-6 px-4 py-16">
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold tracking-tight">Reset your password</h1>
        <p className="text-sm text-muted-foreground">
          Ask your ASB advisor for a 6-digit code. It works once for 15 minutes.
        </p>
      </header>
      <ResetForm />
    </main>
  );
}

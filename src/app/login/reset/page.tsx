import { ResetForm } from "./reset-form";

export default function ResetPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-col gap-6 px-4 py-16">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">Reset your password</h1>
      </header>
      <ResetForm />
    </main>
  );
}

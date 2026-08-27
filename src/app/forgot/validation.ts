// Zod schema + shared types for the "forgot my password" screen. Kept out
// of actions.ts — a "use server" file may export ONLY async functions.

import { z } from "zod";

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export const forgotSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name."),
  email: z.string().trim().min(1, "Enter your school email.").email("Enter a valid email address."),
});

export type ForgotInput = z.infer<typeof forgotSchema>;

// Zod schema + shared types for the change-password screen. Kept out of
// actions.ts — a "use server" file may export ONLY async functions.

import { z } from "zod";

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export const changePasswordSchema = z
  .object({
    // Omitted by the client when the account has mustChangePassword: true —
    // they're signing in with a temp password Mr. Pham gave them, so there's
    // no "current password" of their own to confirm yet.
    currentPassword: z.string().optional(),
    newPassword: z.string().min(8, "New password must be at least 8 characters."),
    confirm: z.string().min(1, "Confirm your new password."),
  })
  .refine((data) => data.newPassword === data.confirm, {
    message: "Passwords don't match.",
    path: ["confirm"],
  });

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

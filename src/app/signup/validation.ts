// Zod schemas + shared types for the signup screen. Kept out of actions.ts
// — a "use server" file may export ONLY async functions.

import { z } from "zod";

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: "exists" };

export const signupSchema = z
  .object({
    name: z.string().trim().min(2, "Enter your full name."),
    email: z.string().trim().min(1, "Enter your school email.").email("Enter a valid email address."),
    password: z.string().min(8, "Password must be at least 8 characters."),
    confirm: z.string().min(1, "Confirm your password."),
    next: z.string().optional(),
  })
  .refine((data) => data.password === data.confirm, {
    message: "Passwords don't match.",
    path: ["confirm"],
  });

export type SignupInput = z.infer<typeof signupSchema>;

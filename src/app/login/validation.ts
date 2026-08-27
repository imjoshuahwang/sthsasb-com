// Zod schemas + shared types for the login screen. Kept out of actions.ts
// because a "use server" file may export ONLY async functions — anything
// else (schemas, consts, non-type exports) has to live in a plain sibling
// module like this one.

import { z } from "zod";

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export const studentLoginSchema = z.object({
  email: z.string().trim().min(1, "Enter your school email.").email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
  next: z.string().optional(),
});

export const staffLoginSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name."),
  email: z.string().trim().min(1, "Enter your school email.").email("Enter a valid email address."),
  code: z.string().trim().min(1, "Enter the staff code."),
  next: z.string().optional(),
});

export type StudentLoginInput = z.infer<typeof studentLoginSchema>;
export type StaffLoginInput = z.infer<typeof staffLoginSchema>;

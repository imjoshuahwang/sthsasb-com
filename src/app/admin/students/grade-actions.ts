"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/data";
import { staffAction, type ActionResult } from "@/lib/actions";
import { revalidatePublicLeaderboard } from "@/lib/data/public-cache";
import { revalidateFor } from "../revalidate";

const gradeSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1),
  gradeLevel: z.union([z.literal(9), z.literal(10), z.literal(11), z.literal(12), z.null()]),
});

export async function setStudentGradeAction(
  input: z.infer<typeof gradeSchema>,
): Promise<ActionResult> {
  return staffAction("Couldn't set that grade.", async (session) => {
    const parsed = gradeSchema.parse(input);
    await db.setStudentGrade({ ...parsed, actor: session.email });
    revalidateFor("admin");
    revalidatePath("/leaderboard");
    revalidatePublicLeaderboard();
  });
}

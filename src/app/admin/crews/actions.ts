"use server";

import { z } from "zod";
import { db } from "@/lib/data";
import { staffAction, type ActionResult } from "@/lib/actions";
import { opportunityScheduleSchema, timeOfDaySchema } from "@/lib/opportunities/schedule";
import { revalidatePublicBoardsSwr } from "@/lib/data/public-cache";
import { revalidateFor } from "../revalidate";

// Practice crews (#179). Staff only. The backend owns the crew rules
// (class year vs club, roster membership); these schemas stop obvious
// garbage at the boundary and every refusal reaches the caller as a sentence.

const crewSchema = z.object({
  kind: z.enum(["class", "club"], { message: "A crew is for a class or a club." }),
  classYear: z.number().int().optional(),
  clubName: z.string().optional(),
  name: z.string().trim().min(1, "Give the crew a name."),
  location: z.string().trim().optional(),
});

export async function createCrewAction(
  input: z.input<typeof crewSchema>,
): Promise<ActionResult<{ id: string; name: string }>> {
  return staffAction("Couldn't create that crew.", async (session) => {
    const parsed = crewSchema.parse(input);
    const crew = await db.createCrew({ ...parsed, actor: session.email });
    revalidateFor("admin");
    return { id: crew.id, name: crew.name };
  });
}

const membersSchema = z.object({
  crewId: z.string().min(1, "Pick a crew."),
  emails: z.array(z.string().trim().min(1)).min(1, "Select at least one student."),
});

export async function addCrewMembersAction(
  input: z.input<typeof membersSchema>,
): Promise<ActionResult<{ added: number }>> {
  return staffAction("Couldn't add those students.", async (session) => {
    const parsed = membersSchema.parse(input);
    const added = await db.addCrewMembers({ ...parsed, actor: session.email });
    revalidateFor("admin");
    return { added };
  });
}

export async function removeCrewMembersAction(
  input: z.input<typeof membersSchema>,
): Promise<ActionResult<{ removed: number }>> {
  return staffAction("Couldn't remove those students.", async (session) => {
    const parsed = membersSchema.parse(input);
    const removed = await db.removeCrewMembers({ ...parsed, actor: session.email });
    revalidateFor("admin");
    return { removed };
  });
}

const practiceSchema = z.object({
  crewId: z.string().min(1, "Pick a crew."),
  template: z.object({
    title: z.string().trim().min(1, "Give the practice a title."),
    description: z.string().optional(),
    location: z.string().trim().min(1, "Where do they meet? Enter the practice spot."),
    startTime: timeOfDaySchema,
    durationMinutes: z.number().int().min(1, "A practice has to last at least a minute.").max(24 * 60),
    hoursValue: z.number().min(0, "Hours can't be negative."),
    bonusHours: z.number().min(0, "Bonus hours can't be negative.").optional(),
  }),
  schedule: opportunityScheduleSchema,
});

/** A recurring practice: one series with a spot, expanded into dated shifts
 *  that crew members check in to. Capacity is the backend's call. */
export async function createCrewPracticeAction(
  input: z.input<typeof practiceSchema>,
): Promise<ActionResult<{ seriesId: string; added: number }>> {
  return staffAction("Couldn't schedule those practices.", async (session) => {
    const { crewId, template, schedule } = practiceSchema.parse(input);
    const result = await db.createCrewPractice({
      crewId,
      template: { ...template, description: template.description ?? "", bonusHours: template.bonusHours ?? 0, capacity: 1 },
      schedule,
      actor: session.email,
    });
    revalidateFor("admin");
    revalidatePublicBoardsSwr();
    return result;
  });
}

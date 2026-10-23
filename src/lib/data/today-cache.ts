import { unstable_cache } from "next/cache";
import { db } from "@/lib/data";
import { loadToday } from "./today";

/** Shared across students and staff; the argument is the school-local day. */
export const getCachedToday = unstable_cache(
  (day: string) => loadToday(db, day),
  ["today-board-v1"],
  { revalidate: 60 },
);

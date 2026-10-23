import { createSlidingWindowLimiter } from "@/lib/rate-limit";

/** 30 feed requests a minute per address: calendar apps poll hourly, so only guessing hits this. */
export const feedLimiter = createSlidingWindowLimiter({ limit: 30, windowMs: 60_000 });

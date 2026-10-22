import { notFound } from "next/navigation";
import { connection } from "next/server";

/** Smoke-only: throws on demand so Playwright can prove the error boundary. 404 unless SMOKE_FORCE_ERROR=1. */
export default async function SmokeBoom() {
  await connection();
  if (process.env.SMOKE_FORCE_ERROR !== "1") notFound();
  throw new Error("smoke: forced failure");
}

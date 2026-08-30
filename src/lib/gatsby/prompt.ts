// Builds the system message for the Gatsby chat.
//
// Gatsby's identity, school knowledge, tone, and operating rules live in
// `glm.md` at the repo root — a plain markdown file, not a string literal in
// here, so Mr. Pham (or anyone) can retune the assistant by editing prose and
// reloading the page. No deploy, no TypeScript, no rebuild.
//
// Read from disk server-side only. `glm.md` is at the repo root rather than
// under src/ precisely so it reads as a document you edit, not source you ship.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { schoolContext } from "@/lib/gatsby/school-context";

const GLM_PATH = path.join(process.cwd(), "glm.md");

/** Used when glm.md is missing or unreadable. Deliberately keeps the one rule
 *  that must survive any file-system problem: assist-only, never autonomous. */
const MINIMAL_IDENTITY = `You are Gatsby, the assistant inside the Santa Teresa High School ASB staff
dashboard. You assist only — you never take actions autonomously and you have
no write access from this chat. You cannot see live school data; when a real
number is needed, name the page in the app that has it. Be brief and plain.`;

// Cached per process. glm.md is read once and reused for every message in
// every conversation; a school's assistant persona does not change between two
// keystrokes, and re-reading it per token-stream would be a syscall per reply.
// A dev editing glm.md restarts the server anyway (Turbopack does not watch
// files outside the module graph), which is called out in the file itself.
let cached: Promise<string> | null = null;

async function loadIdentity(): Promise<string> {
  try {
    const text = await readFile(GLM_PATH, "utf8");
    if (!text.trim()) throw new Error("glm.md is empty");
    return text;
  } catch (error) {
    console.warn(
      `gatsby/prompt: could not read glm.md (${(error as Error).message}) — using the minimal built-in identity`,
    );
    return MINIMAL_IDENTITY;
  }
}

/**
 * The live-configuration tail: facts that come from env vars rather than
 * prose, so glm.md never has to be edited when a deployment differs. Kept
 * short — everything durable belongs in glm.md.
 */
function environmentTail(): string {
  const drive = schoolContext.driveUrlMisconfigured
    ? "The shared ASB Drive folder is NOT configured in this deployment (STHS_GOOGLE_DRIVE_URL is unset), so do not hand out a Drive link — say it needs setting up in /admin/settings."
    : `The shared ASB Drive folder for this deployment is ${schoolContext.driveUrl}.`;
  return `\n\n---\n\n## This deployment\n\n${drive}`;
}

export async function gatsbySystemPrompt(): Promise<string> {
  cached ??= loadIdentity();
  return (await cached) + environmentTail();
}

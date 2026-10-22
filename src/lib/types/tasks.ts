import type { ADVISOR_CHANNEL_ID } from "../../../config/db-literals";
export type TaskStage = "backlog" | "in_progress" | "review" | "completed";

export interface AsbTask {
  id: string;
  title: string;
  stage: TaskStage;
  event: string | null;
  assignee: string | null;
  createdBy: string;
  createdAt: string;
}

// The advisor channel id is a legacy DB id (config/db-literals.ts), not copy; show ADVISOR_LABEL.
export type MessageChannel = typeof ADVISOR_CHANNEL_ID | "homecoming" | "rallies" | "fundraisers";

export interface AsbMessage {
  id: string;
  channel: MessageChannel;
  body: string;
  author: string;
  createdAt: string;
}

export type PaperworkState = "draft" | "submitted" | "under_review" | "approved" | "tabled" | "rejected" | "completed";

/** Status-only workflow record. The app tracks workflow, not source files. */
export interface PaperworkItem {
  id: string;
  title: string;
  type: string;
  state: PaperworkState;
  createdBy: string;
  createdAt: string;
}

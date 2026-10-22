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

// "mr-pham" is a legacy DB id (check constraint in 0002_gatsby_manager.sql), not copy; show ADVISOR_LABEL.
export type MessageChannel = "mr-pham" | "homecoming" | "rallies" | "fundraisers";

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

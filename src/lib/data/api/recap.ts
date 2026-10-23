import type { Recap } from "../../types";

export interface RecapAPI {
  /** What is new for this student since roster.last_seen_at, at most 4 lines
   *  (hours, requests, shifts, events). Empty on first ever visit or an unknown email. */
  recapSince(studentEmail: string): Promise<Recap>;
  /** Advances last_seen_at to `now` and returns whether it moved. Session guard: a first visit
   *  always stamps; otherwise a non-dismiss call (session start) moves it only when the stamp is
   *  older than SESSION_GAP_MS AND nothing is unseen, so a second tab or reload never erases
   *  items the card still shows. `dismiss: true` always moves it. Unknown email: false. */
  markSeen(studentEmail: string, opts?: { dismiss?: boolean; now?: string }): Promise<boolean>;
}

import { type SupabaseClient } from "@supabase/supabase-js";
import { type EventPlan, type Opportunity, type OpportunitySeries, type OpportunityStatus, type OpportunityWithCounts, type ResolvedSignup, type ShiftTemplate } from "../../types";
import { schoolTimeOf } from "../../opportunities";
import { countsFor, slotSignups } from "../core";
import { OpportunityRow, OpportunityEventRow, OpportunitySeriesRow, SignupRow, num, oppFromRow, eventFromRow, seriesFromRow, signupFromRow } from "./rows";
import { chunk, fetchAllRows } from "./paging";

/** Active signups ordered by created_at: the first `capacity` are confirmed,
 * the rest are waitlist (see core slotSignups). */
export function resolveRows(rows: SignupRow[], capacity: number): ResolvedSignup[] {
  return slotSignups(rows.map(signupFromRow), capacity);
}

export async function fetchOpportunityRow(sb: SupabaseClient, id: string): Promise<OpportunityRow | null> {
  const { data, error } = await sb.from("opportunities").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`opportunities select failed: ${error.message}`);
  return data as OpportunityRow | null;
}

export async function fetchActiveSignupRows(sb: SupabaseClient, opportunityIds?: string[]): Promise<SignupRow[]> {
  if (opportunityIds?.length === 0) return [];
  return fetchAllRows<SignupRow>("signups select failed", (from, to) => {
    let query = sb.from("signups").select("*").eq("state", "active");
    if (opportunityIds) query = query.in("opportunity_id", opportunityIds);
    return query.order("created_at", { ascending: true }).order("id", { ascending: true }).range(from, to);
  });
}

export async function resolveForOpportunity(sb: SupabaseClient, opportunityId: string): Promise<ResolvedSignup[]> {
  const [oppRow, rows] = await Promise.all([
    fetchOpportunityRow(sb, opportunityId),
    fetchActiveSignupRows(sb, [opportunityId]),
  ]);
  return resolveRows(rows, oppRow?.capacity ?? 0);
}

export async function withCounts(sb: SupabaseClient, o: Opportunity): Promise<OpportunityWithCounts> {
  const { count, error } = await sb
    .from("signups").select("id", { count: "exact", head: true })
    .eq("opportunity_id", o.id).eq("state", "active");
  if (error) throw new Error(`signups count failed: ${error.message}`);
  return countsFor(o, count ?? 0);
}

// --- Parent events, series, and recurrence ---------------------------------

/** What a student is allowed to see on the board — the same filter
 *  listOpportunities applies when `includeHidden` is false. */
export const VISIBLE_SHIFT_STATUSES: OpportunityStatus[] = ["open", "closed"];

/** One `in (...)` query for the active-signup counts of ANY number of
 *  opportunities. Every plan read goes through this rather than a per-shift
 *  `count: exact` head request — a 40-date series would otherwise be 40 round
 *  trips just to render "spots left". */
export async function bulkActiveCounts(sb: SupabaseClient, ids: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (ids.length === 0) return counts;
  // Counted in Postgres (migration 0027): one row per opportunity instead of
  // one row per active signup.
  for (const part of chunk(ids, 200)) {
    const rows = await fetchAllRows<{ opportunity_id: string; active_count: number | string }>(
      "signups count failed",
      (from, to) => sb.rpc("active_signup_counts", { p_ids: part }).range(from, to),
    );
    for (const r of rows) counts.set(r.opportunity_id, Number(r.active_count));
  }
  return counts;
}

export const attachCounts = countsFor;

/** Every column an app writer may put in an `opportunities` insert/update.
 *  Deliberately absent: `confirmed_count` (maintained by the signup triggers and
 *  locked down by 0039) and the 0031 slot/seq/shift_range/overlap_exempt
 *  columns, which belong to signups. Adding a column here is a decision. */
export const OPPORTUNITY_WRITE_COLUMNS = [
  "event_id", "series_id", "title", "description", "details", "location", "category", "starts_at", "ends_at",
  "capacity", "hours_value", "bonus_hours", "color", "image_url", "status", "publish_at", "created_by",
] as const;
export type OpportunityWriteColumn = typeof OPPORTUNITY_WRITE_COLUMNS[number];
export type OpportunityWrite = Partial<Record<OpportunityWriteColumn, unknown>>;

/** Rejects (at compile time by type, at run time by key) any column outside the allow-list. */
export function opportunityWrite<T extends OpportunityWrite>(payload: T): T {
  const allowed: ReadonlySet<string> = new Set(OPPORTUNITY_WRITE_COLUMNS);
  for (const k of Object.keys(payload)) {
    if (!allowed.has(k)) throw new Error(`opportunities write refused: ${k} is not a writable column`);
  }
  return payload;
}

/** The `opportunities` insert payload for one dated shift of a template. The
 *  single place shift columns are named, so createEventPlan, copyEvent and a
 *  series schedule change cannot drift apart. */
export function shiftInsert(input: {
  eventId: string; seriesId: string | null; template: ShiftTemplate;
  startsAt: string; endsAt: string; status: OpportunityStatus;
  publishAt: string | null; imageUrl: string | null; color: string; category: string;
  createdBy: string;
}): OpportunityWrite {
  return opportunityWrite({
    event_id: input.eventId,
    series_id: input.seriesId,
    title: input.template.title,
    description: input.template.description,
    details: input.template.details ?? "",
    location: input.template.location,
    category: input.category,
    starts_at: input.startsAt,
    ends_at: input.endsAt,
    capacity: input.template.capacity,
    hours_value: input.template.hoursValue,
    bonus_hours: input.template.bonusHours,
    color: input.color,
    image_url: input.imageUrl,
    status: input.status,
    publish_at: input.publishAt,
    created_by: input.createdBy,
  });
}

/** The template a stored shift row represents, recovered from its columns.
 *  Used by copyEvent and by the scoped series edits, which both need to
 *  re-stamp an existing occurrence onto a different date. */
export function templateOfRow(r: OpportunityRow): ShiftTemplate {
  return {
    title: r.title, description: r.description, details: r.details ?? "", location: r.location,
    startTime: schoolTimeOf(r.starts_at),
    durationMinutes: Math.max(
      1, Math.round((new Date(r.ends_at).getTime() - new Date(r.starts_at).getTime()) / 60_000),
    ),
    capacity: r.capacity,
    hoursValue: num(r.hours_value),
    bonusHours: r.bonus_hours == null ? 0 : num(r.bonus_hours),
  };
}

/**
 * Every requested event with its series and its dated shifts, in a FIXED four
 * queries no matter how many events, series or shifts come back: events,
 * then series and shifts in parallel, then one bulk signup count. Nothing in
 * here loops over a round trip.
 *
 * `eventIds` omitted means "every event". `includeHidden` false hides
 * draft/scheduled/archived shifts and then omits any event left with none,
 * matching listOpportunities' visibility rule.
 */
export async function loadPlans(
  sb: SupabaseClient, opts: { eventIds?: string[]; includeHidden?: boolean },
): Promise<EventPlan[]> {
  let eventQuery = sb.from("opportunity_events").select("*");
  if (!opts.includeHidden) eventQuery = eventQuery.is("archived_at", null);
  if (opts.eventIds) {
    if (opts.eventIds.length === 0) return [];
    eventQuery = eventQuery.in("id", opts.eventIds);
  }
  const { data: eventData, error: eventErr } = await eventQuery
    .order("created_at", { ascending: false });
  if (eventErr) throw new Error(`opportunity_events select failed: ${eventErr.message}`);
  const eventRows = (eventData ?? []) as OpportunityEventRow[];
  if (eventRows.length === 0) return [];
  const ids = eventRows.map((e) => e.id);

  let shiftQuery = sb.from("opportunities").select("*").in("event_id", ids);
  if (!opts.includeHidden) shiftQuery = shiftQuery.in("status", VISIBLE_SHIFT_STATUSES).is("archived_at", null);
  const [seriesRes, shiftRes] = await Promise.all([
    sb.from("opportunity_series").select("*").in("event_id", ids)
      .order("created_at", { ascending: true }),
    shiftQuery.order("starts_at", { ascending: true }),
  ]);
  if (seriesRes.error) throw new Error(`opportunity_series select failed: ${seriesRes.error.message}`);
  if (shiftRes.error) throw new Error(`opportunities select failed: ${shiftRes.error.message}`);

  const shiftRows = (shiftRes.data ?? []) as OpportunityRow[];
  const counts = await bulkActiveCounts(sb, shiftRows.map((r) => r.id));

  const seriesByEvent = new Map<string, OpportunitySeries[]>();
  for (const r of (seriesRes.data ?? []) as OpportunitySeriesRow[]) {
    const list = seriesByEvent.get(r.event_id) ?? [];
    list.push(seriesFromRow(r));
    seriesByEvent.set(r.event_id, list);
  }
  const shiftsByEvent = new Map<string, OpportunityWithCounts[]>();
  for (const r of shiftRows) {
    const opp = oppFromRow(r);
    const list = shiftsByEvent.get(opp.eventId) ?? [];
    list.push(attachCounts(opp, counts.get(opp.id) ?? 0));
    shiftsByEvent.set(opp.eventId, list);
  }

  const plans: EventPlan[] = [];
  for (const row of eventRows) {
    const shifts = shiftsByEvent.get(row.id) ?? [];
    // An event whose shifts are all hidden is not an event a student has any
    // way to act on, so it is omitted rather than rendered empty.
    if (!opts.includeHidden && shifts.length === 0) continue;
    plans.push({ event: eventFromRow(row), series: seriesByEvent.get(row.id) ?? [], shifts });
  }
  return plans;
}

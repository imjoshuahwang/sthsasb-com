import type { EventPlan, Opportunity, OpportunityEvent, OpportunitySeries, OpportunityStatus, ShiftTemplate } from "../../types";
import type { DataAPI } from "../api";
import { daysBetweenSchoolDates, expandSchedule, expandScheduleDates, opportunityScheduleSchema, schoolDateOf, schoolDateSchema, schoolTimeOf, schoolWallClockToInstant, shiftDateBy, shiftTemplateSchema } from "../../opportunities";
import { planId, store, log } from "./store";
import { assertCapacity } from "../core";
import { generateShiftDay } from "../core/shift-day";
import { resolve, assertDeletable, archiveShifts, withCounts, planFor, buildShift, templateOf, applyTemplate, earliestScheduleDate } from "./helpers";

export const eventsDb: Pick<DataAPI, "getEventsByIds" | "listEventPlans" | "getEventPlan" | "getEventPlanForOpportunity" | "getPublicOpportunityDetail" | "createEventPlan" | "createShiftDay" | "copyEvent" | "updateSeries" | "updateEvent" | "deleteEvent" | "archiveEvent" | "listSeries"> = {
  async createShiftDay({ event, template, day, status, actor, eligibleGrades }) {
    const slots = generateShiftDay(day);
    const validated = shiftTemplateSchema.parse(template);
    const s = store();
    const seqBefore = s.seq;
    const planSeqBefore = s.planSeq;
    const now = new Date().toISOString();
    try {
      const ev: OpportunityEvent = { ...event, id: planId(s, "ev"), createdAt: now };
      const series: OpportunitySeries[] = [];
      const shifts: Opportunity[] = [];
      for (const slot of slots) {
        const t: ShiftTemplate = { ...validated, startTime: slot.startTime, durationMinutes: slot.durationMinutes, capacity: slot.capacity, hoursValue: slot.durationMinutes / 60 };
        const sr: OpportunitySeries = { id: planId(s, "sr"), eventId: ev.id, template: t, schedule: { kind: "dates", dates: [day.date] }, createdBy: actor, createdAt: now };
        series.push(sr);
        shifts.push({ ...buildShift(s, { eventId: ev.id, seriesId: sr.id, template: t, startsAt: slot.startsAt, endsAt: slot.endsAt, status, publishAt: null, imageUrl: null, color: ev.color, category: ev.category, createdBy: actor, createdAt: now }), eligibleGrades: eligibleGrades ?? null });
      }
      s.events.push(ev);
      s.series.push(...series);
      s.opportunities.push(...shifts);
      log(s, actor, "event.create", "event", ev.id, `Created "${ev.name}" — ${shifts.length} shifts`);
      return planFor(s, ev, true);
    } catch (error) {
      s.seq = seqBefore;
      s.planSeq = planSeqBefore;
      throw error;
    }
  },
  async getEventsByIds(ids) {
    const s = store();
    // Same contract as the Supabase side: deduplicate, skip unknown ids rather
    // than returning holes, and make no promise about order. Callers build a
    // map from the result, so order never mattered — saying so keeps the two
    // backends honestly interchangeable instead of one accidentally depending
    // on insertion order the database would not reproduce.
    const wanted = new Set(ids.filter(Boolean));
    if (wanted.size === 0) return [];
    return s.events.filter((ev) => wanted.has(ev.id));
  },

  async listEventPlans(opts) {
    const s = store();
    const includeHidden = opts?.includeHidden ?? false;
    return s.events
      .filter((ev) => includeHidden || !ev.archivedAt)
      .map((ev) => planFor(s, ev, includeHidden))
      // An event whose every shift is hidden is itself hidden — otherwise the
      // student board would grow empty cards for drafts they can't open.
      .filter((plan) => includeHidden || plan.shifts.length > 0)
      .sort((a, b) => {
        const anchor = (p: EventPlan) => p.shifts[0]?.startsAt ?? p.event.createdAt;
        return anchor(a).localeCompare(anchor(b));
      });
  },
  async getEventPlan(eventId) {
    const s = store();
    const ev = s.events.find((e) => e.id === eventId);
    // No includeHidden here on purpose: this is the planner's read, and an
    // organizer looking at their own event must see their own drafts.
    return ev ? planFor(s, ev, true) : null;
  },
  async getEventPlanForOpportunity(opportunityId) {
    const s = store();
    const o = s.opportunities.find((x) => x.id === opportunityId);
    if (!o) return null;
    const ev = s.events.find((e) => e.id === o.eventId);
    return ev ? planFor(s, ev, true) : null;
  },
  async getPublicOpportunityDetail(opportunityId) {
    const s = store();
    const o = s.opportunities.find((x) => x.id === opportunityId);
    if (!o) return null;
    const siblings = s.opportunities
      .filter((shift) => shift.eventId === o.eventId && !shift.archivedAt && (shift.status === "open" || shift.status === "closed"))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map((shift) => withCounts(s, shift));
    return {
      opportunity: withCounts(s, o),
      event: siblings.length > 1 ? s.events.find((event) => event.id === o.eventId) ?? null : null,
      siblings,
    };
  },

  async createEventPlan({ event, series, shifts, status, publishAt, imageUrl, actor }) {
    const s = store();
    const seqBefore = s.seq;
    const planSeqBefore = s.planSeq;
    const now = new Date().toISOString();
    try {
      // ---- BUILD. Nothing in this block touches the store. Every validation
      // failure (a bad schedule, an impossible template, a schedule longer
      // than a school year) throws from here, with the store untouched, so a
      // rejected plan cannot leave a half-published event behind.
      const ev: OpportunityEvent = { ...event, id: planId(s, "ev"), createdAt: now };
      const newSeries: OpportunitySeries[] = [];
      const newShifts: Opportunity[] = [];
      const common = {
        eventId: ev.id, status, publishAt: publishAt ?? null, imageUrl: imageUrl ?? null,
        color: ev.color, category: ev.category, createdBy: actor, createdAt: now,
      };
      if (series?.schedule) {
        const template = shiftTemplateSchema.parse(series.template);
        const schedule = opportunityScheduleSchema.parse(series.schedule);
        const sr: OpportunitySeries = {
          id: planId(s, "sr"), eventId: ev.id, template, schedule,
          createdBy: actor, createdAt: now,
        };
        newSeries.push(sr);
        // The shared expander, never local date math — see the module comment.
        for (const occ of expandSchedule(schedule, template)) {
          newShifts.push(buildShift(s, {
            ...common, seriesId: sr.id, template, startsAt: occ.startsAt, endsAt: occ.endsAt,
          }));
        }
      }
      // Explicit shifts are IN ADDITION to the expanded ones, and belong to no
      // series — they are one-offs the organizer added by hand.
      for (const shift of shifts ?? []) {
        const template = shiftTemplateSchema.parse(shift.template);
        newShifts.push(buildShift(s, {
          ...common, seriesId: null, template, startsAt: shift.startsAt, endsAt: shift.endsAt,
        }));
      }

      // ---- COMMIT. One synchronous splice per collection, no await, nothing
      // that can throw. Never append-as-you-go: a throw halfway through the
      // expansion above would otherwise leave real shifts hanging off an event
      // the caller believes was never created.
      s.events.push(ev);
      s.series.push(...newSeries);
      s.opportunities.push(...newShifts);
      log(s, actor, "event.create", "event", ev.id,
        `Created "${ev.name}" — ${newShifts.length} ${newShifts.length === 1 ? "shift" : "shifts"}`
        + `${newSeries.length ? ` from a repeating ${newSeries[0].schedule.kind} rule` : ""}`);
      return planFor(s, ev, true);
    } catch (err) {
      // The id counters are the only store state the build phase touched.
      s.seq = seqBefore;
      s.planSeq = planSeqBefore;
      throw err;
    }
  },

  async copyEvent({ eventId, firstDate, name, status, actor }) {
    const s = store();
    const source = s.events.find((e) => e.id === eventId);
    if (!source) throw new Error("event not found");
    const seqBefore = s.seq;
    const planSeqBefore = s.planSeq;
    const now = new Date().toISOString();
    const sourceShifts = s.opportunities
      .filter((o) => o.eventId === eventId)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const sourceSeries = s.series.filter((x) => x.eventId === eventId);
    try {
      // ---- BUILD (same discipline as createEventPlan).
      const target = schoolDateSchema.parse(firstDate);
      const anchor = sourceShifts.length
        ? schoolDateOf(sourceShifts[0].startsAt)
        : earliestScheduleDate(sourceSeries);
      if (!anchor) throw new Error("That event has no shifts or schedule to copy.");
      // ONE delta for every shift. A three-day event stays three days long
      // and Saturday's shift stays three days after Wednesday's, because each
      // shift moves by the same whole number of days rather than being
      // re-anchored individually.
      const delta = daysBetweenSchoolDates(anchor, target);
      const ev: OpportunityEvent = {
        ...source, id: planId(s, "ev"), name: name ?? `${source.name} (copy)`,
        createdBy: actor, createdAt: now,
      };
      // Draft unless told otherwise, so nobody publishes a duplicate by
      // accident. publishAt is dropped: a copy's publish time is never the
      // original's.
      const copyStatus: OpportunityStatus = status ?? "draft";
      const seriesIdMap = new Map<string, string>();
      const newSeries = sourceSeries.map((sr) => {
        // The copied rule is written as the explicit shifted DATES the source
        // series actually landed on, never as a shifted version of the rule
        // itself. Sliding a rule's start/end without touching its weekday or
        // day-of-month fields produces a rule that disagrees with the shifts
        // beside it: copying "every Tuesday, Oct 6-27" to start Thursday Oct
        // 15 moves every shift by 9 days onto Thursdays, while the slid rule
        // still says weekdays:[Tuesday] and re-expands to a different set of
        // dates entirely (three Tuesdays where four Thursday shifts exist).
        // A later "edit all occurrences" re-expands the rule, so that
        // disagreement would silently move a roster onto dates nobody signed
        // up for. Materialising the dates keeps rule and shifts identical by
        // construction, and matches the Supabase backend exactly.
        //
        // Shifting "the 2nd Tuesday of every month" by 9 days has no correct
        // rule-shaped answer anyway; shifting the dates it landed on does.
        const ownDates = sourceShifts
          .filter((o) => o.seriesId === sr.id)
          .map((o) => shiftDateBy(schoolDateOf(o.startsAt), delta));
        const copy: OpportunitySeries = {
          id: planId(s, "sr"), eventId: ev.id, template: { ...sr.template },
          // Fall back to the rule's own expansion only when the series somehow
          // owns no shifts, so a copy never stores an empty date list.
          schedule: {
            kind: "dates",
            dates: ownDates.length
              ? ownDates
              : expandScheduleDates(sr.schedule).map((d) => shiftDateBy(d, delta)),
          },
          createdBy: actor, createdAt: now,
        };
        seriesIdMap.set(sr.id, copy.id);
        return copy;
      });
      const newShifts = sourceShifts.map((o) => {
        // Wall clock is preserved (3pm stays 3pm) and elapsed length is
        // preserved, exactly as expandSchedule does it.
        const startsAt = schoolWallClockToInstant(
          shiftDateBy(schoolDateOf(o.startsAt), delta), schoolTimeOf(o.startsAt),
        );
        const elapsed = new Date(o.endsAt).getTime() - new Date(o.startsAt).getTime();
        return buildShift(s, {
          eventId: ev.id,
          seriesId: o.seriesId ? seriesIdMap.get(o.seriesId) ?? null : null,
          template: templateOf(o),
          startsAt: startsAt.toISOString(),
          endsAt: new Date(startsAt.getTime() + elapsed).toISOString(),
          status: copyStatus, publishAt: null, imageUrl: o.imageUrl ?? null,
          color: ev.color, category: ev.category, createdBy: actor, createdAt: now,
        });
      });

      // ---- COMMIT. Structure only. No signup, no attendance flag and no
      // hours entry is read here, let alone copied: a duplicated event starts
      // with an empty roster, always.
      s.events.push(ev);
      s.series.push(...newSeries);
      s.opportunities.push(...newShifts);
      log(s, actor, "event.copy", "event", ev.id,
        `Copied "${source.name}" to ${target} as "${ev.name}" — `
        + `${newShifts.length} shift(s) moved ${delta} day(s), no signups carried over (${copyStatus})`);
      return planFor(s, ev, true);
    } catch (err) {
      s.seq = seqBefore;
      s.planSeq = planSeqBefore;
      throw err;
    }
  },

  async updateSeries({ seriesId, opportunityId, scope, template, schedule, actor }) {
    const s = store();
    const sr = s.series.find((x) => x.id === seriesId);
    if (!sr) throw new Error("series not found");
    const pivot = s.opportunities.find((o) => o.id === opportunityId);
    if (!pivot) throw new Error("opportunity not found");
    if (pivot.eventId !== sr.eventId) throw new Error("That shift does not belong to this event.");
    const ev = s.events.find((e) => e.id === sr.eventId);
    if (!ev) throw new Error("event not found");
    const now = new Date().toISOString();

    // "occurrence" — the deliberate exception. Detaching FIRST is the whole
    // point: once seriesId is null, a later "change all occurrences" edit
    // walks past this shift instead of silently undoing the exception the
    // organizer just made.
    if (scope === "occurrence") {
      if (schedule) {
        throw new Error('A schedule change only means something at "future" or "series" scope.');
      }
      // Same refusal as the CHECK on opportunities.confirmed_count (GZ006); before any mutation.
      if (typeof template?.capacity === "number" && template.capacity < pivot.capacity) {
        assertCapacity({ newCapacity: template.capacity, confirmedCount: resolve(s, pivot.id).filter((x) => x.slot === "confirmed").length });
      }
      pivot.seriesId = null;
      if (template) applyTemplate(pivot, template);
      log(s, actor, "series.update", "series", sr.id,
        `"${ev.name}" — ${schoolDateOf(pivot.startsAt)} edited on its own and detached from the repeat`);
      return planFor(s, ev, true);
    }

    if (pivot.seriesId !== sr.id) throw new Error("That shift is no longer part of this series.");
    const members = s.opportunities
      .filter((o) => o.seriesId === sr.id)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const earlier = members.filter((o) => o.startsAt < pivot.startsAt);

    let target = sr;
    let scoped = members;
    let split = false;
    // "future" — split the series in two. The old rule keeps the occurrences
    // before the pivot and its OLD template; a new rule owns the pivot and
    // everything after it. "Future" with nothing earlier is just "series":
    // splitting there would leave behind a rule that generates nothing.
    if (scope === "future" && earlier.length > 0) {
      const future = members.filter((o) => o.startsAt >= pivot.startsAt);
      const next: OpportunitySeries = {
        id: planId(s, "sr"), eventId: sr.eventId, template: { ...sr.template },
        schedule: { kind: "dates", dates: future.map((o) => schoolDateOf(o.startsAt)) },
        createdBy: actor, createdAt: now,
      };
      s.series.push(next);
      for (const o of future) o.seriesId = next.id;
      // The old rule is narrowed to the dates it still owns, so re-expanding
      // it can never regenerate the dates that now belong to the split.
      sr.schedule = { kind: "dates", dates: earlier.map((o) => schoolDateOf(o.startsAt)) };
      target = next;
      scoped = future;
      split = true;
    }
    if (template) target.template = { ...target.template, ...template };

    const closed: Opportunity[] = [];
    let removed = 0;
    let added = 0;
    if (schedule) {
      target.schedule = opportunityScheduleSchema.parse(schedule);
      const pivotDate = schoolDateOf(pivot.startsAt);
      // At "future" scope the new rule only governs the pivot forward; dates
      // it produces before the pivot belong to the other half of the split.
      const occurrences = expandSchedule(target.schedule, target.template)
        .filter((occ) => scope === "series" || occ.date >= pivotDate);
      const wanted = new Set(occurrences.map((occ) => occ.date));

      for (const o of scoped) {
        if (wanted.has(schoolDateOf(o.startsAt))) continue;
        // Any signup ever, or any hours entry, means history: close, never delete.
        const hasRoster = s.signups.some((x) => x.opportunityId === o.id)
          || s.hours.some((h) => h.opportunityId === o.id);
        if (hasRoster) {
          // Cancel and report, never delete. Students are on this date; the
          // shift is closed to further signups and detached from the rule, but
          // the roster (and any hours already earned against it) survives and
          // it stays in the returned plan so the caller can see what happened.
          o.status = "closed";
          o.seriesId = null;
          closed.push(o);
        } else {
          s.opportunities = s.opportunities.filter((x) => x.id !== o.id);
          removed += 1;
        }
      }

      const covered = new Set(
        s.opportunities.filter((o) => o.seriesId === target.id).map((o) => schoolDateOf(o.startsAt)),
      );
      for (const occ of occurrences) {
        if (covered.has(occ.date)) continue;
        // New dates inherit the pivot's publication state rather than
        // appearing as drafts on a live event (or as live shifts on a draft).
        s.opportunities.push(buildShift(s, {
          eventId: ev.id, seriesId: target.id, template: target.template,
          startsAt: occ.startsAt, endsAt: occ.endsAt,
          status: pivot.status, publishAt: pivot.publishAt ?? null, imageUrl: pivot.imageUrl ?? null,
          color: ev.color, category: ev.category, createdBy: actor, createdAt: now,
        }));
        added += 1;
      }
    }

    if (template) {
      // Survivors and freshly-created dates alike; the detached ones above are
      // excluded by construction, which is what "detached" is for.
      for (const o of s.opportunities.filter((x) => x.seriesId === target.id)) {
        applyTemplate(o, template);
      }
    }

    const notes = [
      split ? "series split at this occurrence" : null,
      template ? "template updated" : null,
      schedule ? `schedule updated (+${added} new, -${removed} empty date(s))` : null,
      closed.length
        ? `kept and closed rather than deleted (students signed up): ${closed.map((o) => schoolDateOf(o.startsAt)).join(", ")}`
        : null,
    ].filter(Boolean);
    log(s, actor, "series.update", "series", target.id,
      `"${ev.name}" — ${scope} scope: ${notes.join("; ") || "no-op"}`);
    return planFor(s, ev, true);
  },

  async updateEvent(eventId, patch, actor) {
    const s = store();
    const ev = s.events.find((e) => e.id === eventId);
    if (!ev) throw new Error("event not found");
    const before = { ...ev };
    Object.assign(ev, patch, { id: ev.id, createdAt: ev.createdAt, createdBy: ev.createdBy });
    const changed = Object.keys(patch).filter(
      (k) => (before as unknown as Record<string, unknown>)[k] !== (ev as unknown as Record<string, unknown>)[k],
    );
    log(s, actor, "event.update", "event", ev.id, `Edited "${ev.name}": ${changed.join(", ") || "no-op"}`);
    return ev;
  },
  async deleteEvent(eventId, actor) {
    const s = store();
    const ev = s.events.find((e) => e.id === eventId);
    if (!ev) return;
    // Exactly migration 0013's foreign keys: opportunities cascade from the
    // event, signups cascade from the opportunities, and hours_entries are
    // `on delete set null` — credit a student already earned is never deleted
    // along with the event, it just loses its link (opportunityTitle keeps the
    // entry readable on /me).
    const shiftIds = new Set(s.opportunities.filter((o) => o.eventId === eventId).map((o) => o.id));
    assertDeletable(s, shiftIds);
    const signupCount = s.signups.filter((x) => shiftIds.has(x.opportunityId)).length;
    s.opportunities = s.opportunities.filter((o) => o.eventId !== eventId);
    s.series = s.series.filter((x) => x.eventId !== eventId);
    s.signups = s.signups.filter((x) => !shiftIds.has(x.opportunityId));
    for (const h of s.hours) {
      if (h.opportunityId && shiftIds.has(h.opportunityId)) h.opportunityId = null;
    }
    s.events = s.events.filter((e) => e.id !== eventId);
    log(s, actor, "event.delete", "event", eventId,
      `Deleted "${ev.name}" — ${shiftIds.size} shift(s) and ${signupCount} signup(s) removed with it`);
  },
  async archiveEvent(eventId, actor) {
    const s = store();
    const ev = s.events.find((e) => e.id === eventId);
    if (!ev) return;
    ev.archivedAt = ev.archivedAt ?? new Date().toISOString();
    archiveShifts(s.opportunities.filter((o) => o.eventId === eventId));
    log(s, actor, "event.archive", "event", eventId, `Archived event "${ev.name}"`);
  },
  async listSeries(eventId) {
    return store().series
      .filter((x) => x.eventId === eventId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },
};

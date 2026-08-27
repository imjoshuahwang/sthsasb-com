# 31 ideas for sthsasb.com

Asked for "at minimum 20", across opportunities, hours and admin. Each has a
one-line *why* — an idea without a reason it beats the current behaviour is just
a feature request. Marked **[built]** where it now exists in this branch.

## Opportunities

1. **Repeat weekly, with a live count of what it will create.** **[built]**
   Mr. Pham's after-school help runs three afternoons a week all semester —
   45 identical forms is a task that quietly doesn't happen.
2. **Drafts get their own tab, not just a status value.** **[built]**
   "Where's the thing I saved?" had no answer that wasn't "scroll and look".
3. **Two densities on the board — cards that flip, and a condensed list that
   doesn't.** **[built]** At list density a per-row "details" affordance is
   noise, so the row links to the full page instead.
4. **A shift can require a skill or a seat.** "Officers only", "needs a driver",
   "must have done this before" — capacity isn't the only constraint that
   matters, and the alternative is removing people after they sign up.
5. **Clone last year's calendar.** Homecoming, Club Rush and Back-to-School
   Night happen every year with the same shape. Starting from last year's dates
   beats starting from an empty form.
6. **Auto-close signups N hours before start.** **[built]** A student signing
   up at 3:35 for a 3:40 shift isn't a plan, and it breaks the roster you
   printed — signups now close 1h before start automatically, enforced
   server-side (both backends) and shown on the button before a student
   bothers clicking it, independent of whether an admin remembered to flip
   the opportunity to "closed".
7. **Shift swaps.** **[built]** Let a confirmed student offer their spot; the
   first person on the waitlist takes it without an adult in the loop — this
   mechanic already existed (waitlist promotion on cancellation was always
   automatic), so the build was making it *legible*: a confirmed student with
   a waitlist behind them sees "2 students waiting for this spot" and a
   "Give up my spot" button instead of a bare "Cancel", and the confirmation
   says who benefited.
8. **A poster mode with a QR code.** One page per shift, print it, tape it to
   the 803 door. Meets students where they physically are.
9. **Waitlist promotion notices.** Being moved from #3 to confirmed is
   information the student needs *before* the day, not when they check the site.
10. **Weather-aware outdoor shifts.** Quad and field events get a forecast line;
    a rained-out Club Rush that nobody cancelled is a roster of no-shows.

## Hours

11. **Round up to whole hours, everywhere, always.** **[built]**
    90 minutes is 2 hours. Half-hours invite arguing about the tenth.
12. **Semester scoping as the default frame.** **[built]**
    The number that matters is "this semester"; an all-time list buries it.
13. **Name what's blocking credit.** **[built]**
    "Awaiting sign-off" with a count answers the most common support question
    before it's asked.
14. **Add-to-calendar on every signup, with a one-hour alarm.** **[built]**
    A commitment that lives only on a web page is a commitment you have to
    remember to check.
15. **A printable hours record.** **[built]**
    Scholarships and NHS ask for this. The old answer was a screenshot.
16. **"Something missing?" opens a real request, not a hallway conversation.**
    **[built]** It lands in the student's own thread with the advisor attached.
17. **Pace, not just progress.** **[built]** "25h to go — about 13 more
    shifts" is actionable; "0%" is a scold.
18. **Retroactive credit with a reason.** Someone always covers for someone.
    Manual adjustment exists **[built]**; a "covered for X" shorthand doesn't.
19. **Hours by category.** **[built]** Athletics vs. dances vs. clubs vs.
    office, inferred from each shift's title rather than a field nobody would
    reliably fill in — a row of stat tiles on `/admin/hours`, categories with
    no hours yet simply don't appear rather than showing a wall of "0h".
20. **Class and club aggregates.** **[built]** "Class of 2028 has 340 hours"
    is the number that makes a class competition possible — a "By class /
    By club" toggle on the leaderboard, aggregate only, so it carries none of
    the individual-privacy weight the ranked list above it does.

## Admin

21. **An end-of-day verification screen built to finish in under a minute.**
    **[built]** One list, two explicit buttons per student, "everyone showed"
    for the common case, and unverified past shifts that follow you forward.
22. **Every count on the dashboard is a link to the set it counts.** **[built]**
    A number you can't drill into is trivia.
23. **Search that takes sentences.** **[built]**
    "seniors in 5th with no hours" — parsed locally, with the parse echoed back
    so a wrong read is visible instead of silently returning the wrong list.
24. **Audit split by kind.** **[built]**
    "Who gave that student four hours" and "who changed a capacity" are not the
    same question and shouldn't scroll past each other.
25. **Staff hours as their own ledger.** **[built]**
    A chaperone isn't behind on a graduation requirement, and shouldn't appear
    on a student leaderboard.
26. **Password resets with a required message.** **[built]**
    "Your password was reset" without saying what to is a second support
    request.
27. **A signup heat map.** **[built]**
    Answers "which weeks were dead" at a glance, which is the question behind
    every "why is nobody signing up".
28. **A no-show pattern flag.** **[built]** Three no-shows in a semester is a
    conversation, not a punishment — a "No-show pattern" filter chip on the
    roster, and the count turns red with a warning glyph at 3+.
29. **Bulk-message a filtered set.** **[built]** The roster filter already
    produces exactly the group you'd want to message — "Message these 32"
    creates a named thread from whatever's currently filtered and drops you
    straight into composing.
30. **A day view: what happened on this date.** Shifts, attendance, changes,
    tasks completed, paperwork decided. This is the thing that makes an ASB year
    inheritable instead of restarted.
31. **An end-of-year export.** One archive: hours by student, paperwork by
    club, meetings, decisions. Next year's team starts from something.

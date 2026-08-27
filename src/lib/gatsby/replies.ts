// Suggested replies.
//
// The brief called for "three potential replies Mr. Pham could send", and the
// obvious way to build that is to hand every thread to a model. That would be
// the wrong trade here: replies are the highest-frequency interaction on the
// site, the model is a free-tier one with a daily cap, and a rate-limited
// reply box is worse than no reply box.
//
// So suggestions are generated from the shape of the last message — a
// question, an ask for permission, a report of a problem, an offer to help —
// each of which has a small set of answers an activities director actually
// gives. The model is never consulted for this. It stays available for the
// Gatsby console, where the question is genuinely open-ended.

export interface Suggestion { label: string; text: string }

interface Shape {
  id: string;
  test: RegExp;
  build: (ctx: { firstName: string }) => Suggestion[];
}

const SHAPES: Shape[] = [
  {
    id: "permission",
    test: /\b(can (we|i)|are we allowed|is it ok|okay if|permission|may (we|i))\b/i,
    build: () => [
      { label: "Yes", text: "Yes — go ahead. Loop me in if anything changes." },
      { label: "Yes, with a condition", text: "Yes, as long as it's cleared with the front office first and someone's supervising." },
      { label: "Not yet", text: "Hold off for now — that needs to go through an exec vote at the next meeting. Get it on the agenda." },
    ],
  },
  {
    id: "money",
    test: /\b(rpo|purchase|buy|reimburse|receipt|cash box|fundrais|money|budget|\$\d)/i,
    build: () => [
      { label: "File the RPO", text: "File an RPO for it — nothing gets bought before it's approved at a meeting, and I can't reimburse a receipt that came first." },
      { label: "Already approved", text: "That one's already approved. Keep the itemised receipt and hand it in within the week." },
      { label: "Need more detail", text: "Send me the vendor and the exact amount and I'll get it on the next agenda." },
    ],
  },
  {
    id: "problem",
    test: /\b(broken|missing|ran out|out of|can.t find|lost|nobody|no one showed|didn.t work|problem|issue)\b/i,
    build: () => [
      { label: "I'll handle it", text: "Thanks for flagging it — I'll take care of it before then." },
      { label: "Delegate it", text: "Good catch. Can you take that one? I'll mark it as your task so it doesn't get lost." },
      { label: "Ask for detail", text: "What exactly is missing, and by when do you need it? I'd rather over-order than come up short." },
    ],
  },
  {
    id: "offer",
    test: /\b(i can|i'?ll|happy to|i'?m free|count me in|i'?ll do it|volunteer)\b/i,
    build: ({ firstName }) => [
      { label: "Take it", text: `Perfect — it's yours, ${firstName}. I'll put it on the board so nobody doubles up.` },
      { label: "Thanks, covered", text: "Appreciate it — someone's already on that one. I'll grab you for the next thing." },
      { label: "Yes plus more", text: "Yes please. While you're at it, could you also check we've got enough tables?" },
    ],
  },
  {
    id: "scheduling",
    test: /\b(when|what time|which day|schedule|reschedul|move it|meeting|date)\b/i,
    build: () => [
      { label: "Confirm the time", text: "Confirmed for the time on the board — check the calendar tab, it's the source of truth now." },
      { label: "Propose a change", text: "Let's move it. Give me two times that work and I'll pick one and update the calendar." },
      { label: "Check first", text: "Let me check with facilities and I'll confirm by tomorrow." },
    ],
  },
  {
    id: "hours",
    test: /\b(hours|credit|didn.t (get|show)|not showing|review)\b/i,
    build: ({ firstName }) => [
      { label: "I'll check", text: `I'll look at the roster for that date, ${firstName}. If you were on it and got signed off, it'll appear within a day.` },
      { label: "Needs sign-off", text: "That shift hasn't been verified yet — hours land once I check attendance, usually the same week." },
      { label: "Not on the list", text: "You're not on the roster for that one. If you covered for somebody, tell me who and I'll credit it manually." },
    ],
  },
];

const GENERIC: Suggestion[] = [
  { label: "Acknowledge", text: "Got it — thanks for letting me know." },
  { label: "Ask for detail", text: "Can you give me a bit more detail? I want to make sure I'm answering the right question." },
  { label: "Come see me", text: "Come by 803 at lunch and we'll sort it in two minutes." },
];

/** Three replies for the last message in a thread. Deterministic, no model call. */
export function suggestReplies(lastMessage: string | null, authorName: string): Suggestion[] {
  if (!lastMessage) return GENERIC;
  const firstName = authorName.trim().split(/\s+/)[0] || "there";
  for (const shape of SHAPES) {
    if (shape.test.test(lastMessage)) return shape.build({ firstName });
  }
  return GENERIC;
}

// Builds today's ASB agenda deck and hands back one link to present from.
//
// Two paths, same output shape:
//   - SLIDES_TEMPLATE_ID set  -> copy Mr. Pham's template, fill its {{TOKENS}},
//                                then append a slide per dynamic section.
//   - not set                 -> create a plain presentation and append the
//                                same slides. The feature still works before
//                                anyone hands over a template file.

import { db } from "@/lib/data";
import { adminEmails } from "@/lib/auth";
import { buildDeckPlan, type DeckPlan, type DeckSlide } from "./deck";
import {
  batchUpdate, copyTemplate, createPresentation, presentationUrl, shareWith, slideCount,
} from "./google";

export interface DeckResult {
  ok: boolean;
  url?: string;
  presentationId?: string;
  title?: string;
  slideCount?: number;
  warnings: string[];
  error?: string;
  /** Set only when `error` is a missing-env-var preflight failure, so the
   *  button can point someone at setup instead of treating this the same as
   *  a mid-build API error. Empty/absent otherwise. */
  missingEnv?: string[];
}

/** The two service-account vars are required together — the JWT signer
 *  needs both the issuer email and the key to sign with. Named explicitly
 *  (rather than the old single "Google isn't connected" message) so whoever
 *  sees the failure knows exactly which .env entry is missing. */
function missingServiceAccountEnv(): string[] {
  const missing: string[] = [];
  if (!process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim()) missing.push("GOOGLE_SERVICE_ACCOUNT_EMAIL");
  if (!process.env.GOOGLE_PRIVATE_KEY?.trim()) missing.push("GOOGLE_PRIVATE_KEY");
  return missing;
}

/** Slides object ids: letters, digits, underscore and hyphen, 5–50 chars. */
function ids(i: number) {
  return { slide: `asb_s${i}`, title: `asb_s${i}_t`, body: `asb_s${i}_b` };
}

function layoutRequests(slides: DeckSlide[], startIndex: number): unknown[] {
  return slides.flatMap((slide, i) => {
    const { slide: sId, title, body } = ids(i);
    return [
      {
        createSlide: {
          objectId: sId,
          insertionIndex: startIndex + i,
          slideLayoutReference: { predefinedLayout: "TITLE_AND_BODY" },
          placeholderIdMappings: [
            { layoutPlaceholder: { type: "TITLE", index: 0 }, objectId: title },
            { layoutPlaceholder: { type: "BODY", index: 0 }, objectId: body },
          ],
        },
      },
      { insertText: { objectId: title, text: slide.heading } },
      { insertText: { objectId: body, text: slide.lines.join("\n") } },
    ];
  });
}

// Fallback for templates whose master has no TITLE_AND_BODY layout: a blank
// slide with two explicitly-placed text boxes. EMU units — 914400 per inch.
function blankRequests(slides: DeckSlide[], startIndex: number): unknown[] {
  const box = (objectId: string, sId: string, y: number, h: number) => ({
    createShape: {
      objectId,
      shapeType: "TEXT_BOX",
      elementProperties: {
        pageObjectId: sId,
        size: { width: { magnitude: 7772400, unit: "EMU" }, height: { magnitude: h, unit: "EMU" } },
        transform: { scaleX: 1, scaleY: 1, translateX: 685800, translateY: y, unit: "EMU" },
      },
    },
  });
  return slides.flatMap((slide, i) => {
    const { slide: sId, title, body } = ids(i);
    return [
      {
        createSlide: {
          objectId: sId,
          insertionIndex: startIndex + i,
          slideLayoutReference: { predefinedLayout: "BLANK" },
        },
      },
      box(title, sId, 457200, 800100),
      { insertText: { objectId: title, text: slide.heading } },
      { updateTextStyle: { objectId: title, style: { fontSize: { magnitude: 30, unit: "PT" }, bold: true }, fields: "fontSize,bold" } },
      box(body, sId, 1447800, 3200400),
      { insertText: { objectId: body, text: slide.lines.join("\n") } },
      { updateTextStyle: { objectId: body, style: { fontSize: { magnitude: 18, unit: "PT" } }, fields: "fontSize" } },
    ];
  });
}

/** Who the finished deck gets shared with, so it's openable from his laptop. */
function recipients(): string[] {
  const configured = (process.env.SLIDES_SHARE_WITH ?? "")
    .split(",").map((e) => e.trim()).filter(Boolean);
  return configured.length > 0 ? configured : adminEmails();
}

export async function buildTodaysDeck(now = new Date()): Promise<DeckResult> {
  const missingEnv = missingServiceAccountEnv();
  if (missingEnv.length > 0) {
    return {
      ok: false,
      warnings: [],
      error: `Google isn't connected — missing ${missingEnv.join(" and ")} in the environment. See docs/daily-slides.md to set it up.`,
      missingEnv,
    };
  }

  const [opportunities, announcements] = await Promise.all([
    db.listOpportunities(),
    db.listAnnouncements({ activeOnly: true }),
  ]);
  const plan: DeckPlan = buildDeckPlan({ now, opportunities, announcements });

  try {
    const templateId = process.env.SLIDES_TEMPLATE_ID?.trim();
    const presentationId = templateId
      ? await copyTemplate(templateId, plan.title, process.env.SLIDES_FOLDER_ID?.trim() || undefined)
      : await createPresentation(plan.title);

    // Fill the template's placeholders first. replaceAllText is a no-op on a
    // deck that doesn't use the tokens, so this is safe on both paths.
    await batchUpdate(
      presentationId,
      Object.entries(plan.tokens).map(([token, text]) => ({
        replaceAllText: { containsText: { text: token, matchCase: false }, replaceText: text },
      })),
    );

    const warnings: string[] = [];
    if (plan.slides.length > 0) {
      const startIndex = await slideCount(presentationId);
      try {
        await batchUpdate(presentationId, layoutRequests(plan.slides, startIndex));
      } catch {
        // The template's master doesn't expose TITLE_AND_BODY — place the
        // same content by hand rather than returning a half-empty deck.
        warnings.push("Template has no title-and-body layout; used plain text boxes.");
        await batchUpdate(presentationId, blankRequests(plan.slides, startIndex));
      }
    }

    warnings.push(...(await shareWith(presentationId, recipients())));

    return {
      ok: true,
      url: presentationUrl(presentationId),
      presentationId,
      title: plan.title,
      slideCount: await slideCount(presentationId),
      warnings,
    };
  } catch (err) {
    return {
      ok: false,
      warnings: [],
      error: err instanceof Error ? err.message : "Couldn't build the deck.",
    };
  }
}

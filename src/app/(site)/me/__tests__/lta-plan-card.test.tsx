import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { LtaPlanEntry } from "@/lib/data/core/lta-plan";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../lta-plan-actions", () => ({ saveLtaPlanAction: vi.fn(), saveLtaRecapAction: vi.fn() }));

import { LtaPlanCard } from "../lta-plan-card";

const entry: LtaPlanEntry = {
  tableId: "table-1", weekStart: "2026-10-19", ltaDate: "2026-10-23",
  plan: null, recap: null, updatedBy: null, updatedAt: null, overdue: false,
};

it("renders the editable plan with styled fields and a primary save button", () => {
  const html = renderToStaticMarkup(<LtaPlanCard entry={entry} today="2026-10-22" />);
  expect(html).toContain('data-slot="textarea"');
  expect(html).toContain('data-slot="input"');
  expect(html).toContain('data-slot="button"');
  expect(html).toContain("bg-primary");
});

it("renders recap fields with an outlined save button", () => {
  const html = renderToStaticMarkup(<LtaPlanCard entry={entry} today="2026-10-23" />);
  expect(html).toContain('data-slot="input"');
  expect(html).toContain('data-slot="button"');
  expect(html).toContain("border-border bg-background");
});

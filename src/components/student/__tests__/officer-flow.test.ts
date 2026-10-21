// @vitest-environment jsdom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { useOfficerFlow } from "../officer-flow";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe("useOfficerFlow", () => {
  it("walks lead steps then the officer branch and tracks direction", async () => {
    let flow!: ReturnType<typeof useOfficerFlow<"a" | "b">>;
    function Probe() {
      flow = useOfficerFlow<"a" | "b">(["a", "b"]);
      return null;
    }
    const c = document.createElement("div");
    await act(async () => createRoot(c).render(createElement(Probe)));
    expect(flow.step).toBe("a");
    await act(async () => flow.goTo("ask_officer"));
    expect(flow.dir).toBe("fwd");
    await act(async () => flow.pickScope("exec_board"));
    expect(flow.step).toBe("role_picker");
    expect(flow.scope).toBe("exec_board");
    await act(async () => flow.goTo("a"));
    expect(flow.dir).toBe("back");
  });
});

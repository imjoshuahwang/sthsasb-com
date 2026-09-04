import { describe, expect, it } from "vitest";
import { MOTION, MOTION_CLASS } from "@/lib/motion";

describe("motion contract", () => {
  it("keeps controls and route transitions within the product timing budget", () => {
    expect(MOTION.duration.quick).toBeGreaterThanOrEqual(120);
    expect(MOTION.duration.control).toBeLessThanOrEqual(260);
    expect(MOTION.duration.feedback).toBeLessThanOrEqual(260);
    expect(MOTION.duration.route).toBeGreaterThanOrEqual(180);
    expect(MOTION.duration.route).toBeLessThanOrEqual(300);
  });

  it("exports shell and opt-in feature primitives without a runtime dependency", () => {
    expect(MOTION_CLASS.routeContent).toBe("motion-route-content");
    expect(MOTION_CLASS.drawerPanel).toBe("motion-drawer-panel");
    expect(MOTION_CLASS.dialogContent).toBe("motion-dialog-content");
    expect(MOTION_CLASS.toast).toBe("motion-toast");
    expect(MOTION_CLASS.focusReturn).toBe("motion-focus-return");
  });
});

import { describe, expect, it } from "vitest";
import { currentNavLabel, isNavActive } from "../nav-active";

const items = [
  { href: "/admin", label: "Dash", icon: "x" },
  { href: "/admin/hours", label: "Hours", icon: "x" },
];
describe("nav-active", () => {
  it("matches subtree", () => expect(isNavActive("/admin/hours/x", items[1])).toBe(true));
  it("names the longest match", () => expect(currentNavLabel("/admin/hours", items)).toBe("Hours"));
  it("undefined when none", () => expect(currentNavLabel("/zzz", items)).toBeUndefined());
});

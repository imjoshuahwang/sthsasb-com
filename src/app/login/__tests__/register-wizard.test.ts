// @vitest-environment jsdom

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actionState = vi.hoisted(() => ({ error: undefined as string | undefined }));

vi.mock("../actions", () => ({
  register: vi.fn(async () => actionState.error ? { error: actionState.error } : undefined),
}));
vi.mock("@/components/ui/button", async () => {
  const React = await import("react");
  return { Button: (props: React.ComponentProps<"button"> & { loading?: boolean }) => React.createElement("button", props) };
});
vi.mock("@/components/ui/input", async () => {
  const React = await import("react");
  return { Input: (props: React.ComponentProps<"input">) => React.createElement("input", props) };
});
vi.mock("@/components/ui/label", async () => {
  const React = await import("react");
  return { Label: (props: React.ComponentProps<"label">) => React.createElement("label", props) };
});
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  const Context = React.createContext<((value: string) => void) | null>(null);
  return {
    Select: ({ children, onValueChange }: { children: React.ReactNode; onValueChange: (value: string) => void }) => React.createElement(Context.Provider, { value: onValueChange }, children),
    SelectContent: ({ children }: { children: React.ReactNode }) => React.createElement("div", null, children),
    SelectItem: ({ children, value }: { children: React.ReactNode; value: string }) => {
      const select = React.useContext(Context);
      return React.createElement("button", { type: "button", onClick: () => select?.(value) }, children);
    },
    SelectTrigger: (props: React.ComponentProps<"button">) => React.createElement("button", props),
    SelectValue: ({ children }: { children: React.ReactNode }) => React.createElement("span", null, children),
  };
});
vi.mock("@/components/student/officer-flow", async (importOriginal) => {
  const React = await import("react");
  const actual = await importOriginal<typeof import("@/components/student/officer-flow")>();
  return {
    ...actual,
    GRADE_OPTIONS: [{ value: 11, label: "11th grade" }],
    AskOfficerStep: ({ onNo }: { onNo: () => void }) => React.createElement("button", { type: "button", onClick: onNo }, "No"),
    OfficerTypeStep: () => null,
    RolePickerStep: () => null,
  };
});

import { RegisterWizard } from "../register-wizard";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  actionState.error = undefined;
  container = document.createElement("div");
  document.body.replaceChildren(container);
  root = createRoot(container);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callback(0);
    return 0;
  });
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
  await act(async () => {
    root.render(createElement(RegisterWizard, { next: "", studentDomain: "students.esuhsd.org", onStaffClick: () => undefined }));
  });
});

async function click(text: string) {
  const control = [...container.querySelectorAll<HTMLButtonElement>("button")]
    .find((button) => button.textContent === text);
  if (!control) throw new Error(`Missing button: ${text}`);
  await act(async () => control.click());
}

async function change(input: HTMLInputElement, value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function fillAccount(email = "alex@students.esuhsd.org") {
  await change(container.querySelector("#wiz-email")!, email);
  await change(container.querySelector("#wiz-password")!, "long-enough");
  await change(container.querySelector("#wiz-confirm-password")!, "long-enough");
}

async function fillProfile(withId = true) {
  await change(container.querySelector("#wiz-name")!, "Alex Tran");
  await click("11th grade");
  if (withId) {
    for (const [index, digit] of [..."12345678"].entries()) {
      await change(container.querySelector(`#wiz-student-id-${index}`)!, digit);
    }
  }
  await click("Period 5");
}

async function fillValidBasics() {
  await fillAccount();
  await click("Next");
  await fillProfile();
}

describe("RegisterWizard stepped flow", () => {
  it("shows Step 1 of 4 and checks the school domain before moving on", async () => {
    expect(container.textContent).toContain("Step 1 of 4");
    await fillAccount("alex@gmail.com");
    await click("Next");
    expect(container.textContent).toContain("Step 1 of 4");
    expect(container.querySelector("#registration-basics-error")!.textContent).toContain("students.esuhsd.org");
    expect(document.activeElement).toBe(container.querySelector("#wiz-email"));
    await change(container.querySelector("#wiz-email")!, "alex@students.esuhsd.org");
    await click("Next");
    expect(container.textContent).toContain("Step 2 of 4");
    expect(container.querySelector("#wiz-name")).not.toBeNull();
  });

  it("sets autocomplete attributes", async () => {
    const attr = (id: string) => container.querySelector(id)!.getAttribute("autocomplete");
    expect(attr("#wiz-email")).toBe("email");
    expect(attr("#wiz-password")).toBe("new-password");
    expect(attr("#wiz-confirm-password")).toBe("new-password");
    await fillAccount();
    await click("Next");
    expect(attr("#wiz-name")).toBe("name");
  });

  it("counts officer steps as 3 and 4 of 4", async () => {
    await fillValidBasics();
    await click("Next");
    expect(container.textContent).toContain("Step 3 of 4");
  });
});

describe("RegisterWizard rendered validation behavior", () => {
  it("announces a Student ID error and focuses the described invalid digit", async () => {
    await fillAccount();
    await click("Next");
    await fillProfile(false);
    await click("Next");

    const summary = container.querySelector("#registration-basics-error")!;
    const firstDigit = container.querySelector<HTMLInputElement>("#wiz-student-id-0")!;
    expect(summary.getAttribute("role")).toBe("alert");
    expect(summary.textContent).toContain("Student ID must be 8 digits.");
    expect(firstDigit.getAttribute("aria-invalid")).toBe("true");
    expect(firstDigit.getAttribute("aria-describedby")).toBe("registration-basics-error");
    expect(document.activeElement).toBe(firstDigit);
    expect(container.querySelector("#wiz-student-id-1")?.getAttribute("aria-invalid")).toBeNull();
  });

  it("returns from submit step to Basics for a mapped server error and focuses its control", async () => {
    actionState.error = "This email is already registered. Switch to the Sign in tab to sign in.";
    await fillValidBasics();
    await click("Next");
    expect(container.textContent).toContain("No");
    await click("No");

    const summary = container.querySelector("#registration-basics-error")!;
    const email = container.querySelector<HTMLInputElement>("#wiz-email")!;
    expect(summary.getAttribute("role")).toBe("alert");
    expect(summary.textContent).toContain("This email is already registered. Switch to the Sign in tab to sign in.");
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect(email.getAttribute("aria-describedby")).toBe("registration-basics-error");
    expect(document.activeElement).toBe(email);
    expect(container.textContent).not.toContain("No");
  });

  it("keeps an unmapped server error announced on the current submit step", async () => {
    actionState.error = "Too many attempts. Try again in 15 minutes.";
    await fillValidBasics();
    await click("Next");
    await click("No");

    const summary = container.querySelector("#registration-basics-error")!;
    expect(summary.getAttribute("role")).toBe("alert");
    expect(summary.textContent).toContain("Too many attempts. Try again in 15 minutes.");
    expect(document.activeElement).toBe(summary);
    expect(container.textContent).toContain("No");
  });

  it("re-announces and refocuses an identical mapped server error after edit and resubmit", async () => {
    actionState.error = "This email is already registered. Switch to the Sign in tab to sign in.";
    await fillValidBasics();
    await click("Next");
    await click("No");
    const firstSummary = container.querySelector("#registration-basics-error")!;

    await change(container.querySelector("#wiz-email")!, "other@students.esuhsd.org");
    await click("Next");
    await click("Next");
    await click("No");

    const summary = container.querySelector("#registration-basics-error")!;
    const email = container.querySelector<HTMLInputElement>("#wiz-email")!;
    expect(summary).not.toBe(firstSummary);
    expect(summary.textContent).toContain("This email is already registered. Switch to the Sign in tab to sign in.");
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(email);
  });

  it("re-announces repeated unmapped errors and clears presentation for changed and successful results", async () => {
    actionState.error = "Too many attempts. Try again in 15 minutes.";
    await fillValidBasics();
    await click("Next");
    await click("No");
    const firstSummary = container.querySelector("#registration-basics-error")!;
    await click("No");
    expect(container.querySelector("#registration-basics-error")).not.toBe(firstSummary);
    expect(document.activeElement).toBe(container.querySelector("#registration-basics-error"));

    actionState.error = "This email is already registered. Switch to the Sign in tab to sign in.";
    await click("No");
    expect(container.querySelector("#wiz-email")?.getAttribute("aria-invalid")).toBe("true");

    await change(container.querySelector<HTMLInputElement>("#wiz-email")!, "new@students.esuhsd.org");
    actionState.error = undefined;
    await click("Next");
    await click("Next");
    await click("No");
    expect(container.querySelector("#registration-basics-error")).toBeNull();
    expect(container.textContent).toContain("No");
  });
});

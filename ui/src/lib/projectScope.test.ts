import { describe, expect, it } from "vitest";
import { activeScopeIds, inProjectScope, isBlockedOnBoard } from "./projectScope";

describe("projectScope", () => {
  it("drops stored ids that are not projects of this company", () => {
    expect(activeScopeIds(["a", "gone"], ["a", "b"])).toEqual(["a"]);
  });

  it("treats an empty scope as all projects and keeps project-less work in scope", () => {
    expect(inProjectScope([], "a")).toBe(true);
    expect(inProjectScope(["a"], "b")).toBe(false);
    expect(inProjectScope(["a"], null)).toBe(true);
  });

  it("counts a blocked task as on the board only when no open task blocks it", () => {
    const open = { status: "in_progress" } as never;
    const done = { status: "done" } as never;
    expect(isBlockedOnBoard({ status: "blocked", blockedBy: [] })).toBe(true);
    expect(isBlockedOnBoard({ status: "blocked", blockedBy: [done] })).toBe(true);
    expect(isBlockedOnBoard({ status: "blocked", blockedBy: [open] })).toBe(false);
    expect(isBlockedOnBoard({ status: "todo" })).toBe(false);
  });
});

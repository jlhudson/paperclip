import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { Issue } from "@paperclipai/shared";

const STORAGE_KEY = "paperclip.projectScope";
const listeners = new Set<() => void>();

function readRaw(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function parseIds(raw: string): string[] {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function writeIds(ids: string[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Private mode: the scope lasts for this page only.
  }
  listeners.forEach((listener) => listener());
}

/** Stored ids that still name a project of this company. Empty means all projects. */
export function activeScopeIds(stored: readonly string[], projectIds: readonly string[]): string[] {
  const known = new Set(projectIds);
  return stored.filter((id) => known.has(id));
}

/** Work with no project (hires, budget, company-wide asks) always stays in scope. */
export function inProjectScope(scope: readonly string[], projectId: string | null | undefined): boolean {
  return scope.length === 0 || !projectId || scope.includes(projectId);
}

/** Blocked with no open blocking task, so it waits on a person rather than on other work. */
export function isBlockedOnBoard(issue: Pick<Issue, "status" | "blockedBy">): boolean {
  if (issue.status !== "blocked") return false;
  return !(issue.blockedBy ?? []).some((blocker) => blocker.status !== "done" && blocker.status !== "cancelled");
}

/** The global project filter shared by every Cockpit screen, kept in this browser. */
export function useProjectScope(projectIds: readonly string[]) {
  const raw = useSyncExternalStore(subscribe, readRaw, () => "[]");
  const scope = useMemo(() => activeScopeIds(parseIds(raw), projectIds), [raw, projectIds]);
  const toggle = useCallback(
    (id: string) => writeIds(scope.includes(id) ? scope.filter((x) => x !== id) : [...scope, id]),
    [scope],
  );
  const clear = useCallback(() => writeIds([]), []);
  return { scope, toggle, clear };
}

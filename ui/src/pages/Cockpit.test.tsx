// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Cockpit } from "./Cockpit";

const blocked = (id: string, projectId: string, blockedBy: unknown[] = []) => ({
  id,
  identifier: id.toUpperCase(),
  title: `Task ${id}`,
  description: null,
  status: "blocked",
  projectId,
  blockedBy,
  updatedAt: "2026-11-28T00:00:00.000Z",
});

vi.mock("@/api/issues", () => ({
  issuesApi: {
    list: async () => [
      blocked("seo-1", "p1"),
      blocked("ads-2", "p2"),
      blocked("dev-3", "p1", [{ id: "x", status: "in_progress" }]),
    ],
    update: vi.fn(),
  },
}));
vi.mock("@/api/attention", () => ({ attentionApi: { list: async () => ({ items: [] }) } }));
vi.mock("@/api/projects", () => ({
  projectsApi: { list: async () => [{ id: "p1", name: "Harbour" }, { id: "p2", name: "Tidewater" }] },
}));
vi.mock("@/api/agents", () => ({ agentsApi: { list: async () => [] } }));
vi.mock("@/api/dashboard", () => ({ dashboardApi: { summary: async () => null } }));
vi.mock("@/api/auth", () => ({ authApi: { getSession: async () => null } }));
vi.mock("@/context/CompanyContext", () => ({ useCompany: () => ({ selectedCompanyId: "company-1" }) }));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  document.body.innerHTML = "";
  localStorage.clear();
});

async function render(path: string) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/cockpit" element={<Cockpit />} />
            <Route path="/cockpit/:view" element={<Cockpit />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  });
  for (let i = 0; i < 5; i++) await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
  return container;
}

describe("Cockpit inbox", () => {
  it("lists tasks blocked on the board and leaves tasks waiting on other work out", async () => {
    const text = (await render("/cockpit/inbox")).textContent ?? "";
    expect(text).toContain("Task seo-1");
    expect(text).toContain("Task ads-2");
    expect(text).not.toContain("Task dev-3");
  });

  it("applies the project scope and counts what it hides", async () => {
    localStorage.setItem("paperclip.projectScope", JSON.stringify(["p1"]));
    const text = (await render("/cockpit/inbox")).textContent ?? "";
    expect(text).toContain("Task seo-1");
    expect(text).not.toContain("Task ads-2");
    expect(text).toContain("1 more in other projects");
  });
});

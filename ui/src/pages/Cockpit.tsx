import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleHelp, Columns3, EyeOff, Gauge, Inbox, Layers, Stamp, Eye, X, TriangleAlert } from "lucide-react";
import type { Agent, AttentionItem, Issue, Project } from "@paperclipai/shared";
import { Link, NavLink, useParams } from "@/lib/router";
import { useCompany } from "../context/CompanyContext";
import { attentionApi } from "../api/attention";
import { issuesApi } from "../api/issues";
import { projectsApi } from "../api/projects";
import { agentsApi } from "../api/agents";
import { dashboardApi } from "../api/dashboard";
import { authApi } from "../api/auth";
import { describeError } from "../api/errors";
import { queryKeys } from "../lib/queryKeys";
import { cn, agentUrl, formatCents, issueUrl } from "../lib/utils";
import { timeAgo } from "../lib/timeAgo";
import { inProjectScope, isBlockedOnBoard, useProjectScope } from "../lib/projectScope";
import { useAttentionCloseActions } from "../hooks/useAttentionViews";
import { AttentionQueueRow } from "../components/AttentionQueueRow";
import { StatusIcon } from "../components/StatusIcon";
import { Button } from "../components/ui/button";

type Kind = "blocked" | "ask" | "approve" | "review" | "alert";
type Row =
  | { key: string; kind: "blocked"; projectId: string | null; at: string; issue: Issue }
  | { key: string; kind: Exclude<Kind, "blocked">; projectId: string | null; at: string; item: AttentionItem };

const KIND_LABEL: Record<Kind, string> = { blocked: "Blocked", ask: "Asks", approve: "Approve", review: "Review", alert: "Alerts" };
const KIND_ICON: Record<Kind, ReactNode> = {
  blocked: <StatusIcon status="blocked" />,
  ask: <CircleHelp className="h-4 w-4 text-muted-foreground" />,
  approve: <Stamp className="h-4 w-4 text-muted-foreground" />,
  review: <Eye className="h-4 w-4 text-muted-foreground" />,
  alert: <TriangleAlert className="h-4 w-4 text-muted-foreground" />,
};
const LANES = ["blocked", "in_review", "in_progress", "todo"] as const;
const LANE_LABEL: Record<(typeof LANES)[number], string> = { blocked: "Blocked", in_review: "In review", in_progress: "In progress", todo: "Todo" };

function attentionKind(item: AttentionItem): Exclude<Kind, "blocked"> {
  if (item.sourceKind === "approval" || item.sourceKind === "join_request") return "approve";
  if (item.sourceKind === "issue_thread_interaction" || item.sourceKind === "decision") return "ask";
  if (item.sourceKind === "review") return "review";
  return "alert";
}

function useCockpitData(companyId: string) {
  const projects = useQuery({ queryKey: queryKeys.projects.list(companyId), queryFn: () => projectsApi.list(companyId) });
  const agents = useQuery({ queryKey: queryKeys.agents.list(companyId), queryFn: () => agentsApi.list(companyId) });
  const feed = useQuery({ queryKey: [...queryKeys.attention(companyId), "cockpit"], queryFn: () => attentionApi.list(companyId) });
  const tasks = useQuery({
    queryKey: [...queryKeys.issues.list(companyId), "cockpit"],
    queryFn: () =>
      issuesApi.list(companyId, { status: LANES.join(","), includeBlockedBy: true, includeAgentCreatedTasks: true, limit: 500 }),
  });
  const projectList: Project[] = projects.data ?? [];
  const projectIds = useMemo(() => projectList.map((p) => p.id), [projectList]);
  const { scope, toggle, clear } = useProjectScope(projectIds);

  const rows = useMemo<Row[]>(() => {
    const blocked = (tasks.data ?? []).filter(isBlockedOnBoard);
    const blockedIds = new Set(blocked.map((issue) => issue.id));
    const blockedRows: Row[] = blocked
      .map((issue) => ({ key: `issue:${issue.id}`, kind: "blocked" as const, projectId: issue.projectId, at: String(issue.updatedAt), issue }))
      .sort((a, b) => a.at.localeCompare(b.at));
    const feedRows: Row[] = (feed.data?.items ?? [])
      .filter((item) => !item.obligationLeadId && !(item.relatedIssue && blockedIds.has(item.relatedIssue.id)))
      .map((item) => ({ key: item.id, kind: attentionKind(item), projectId: item.project?.id ?? null, at: item.activityAt, item }));
    return [...blockedRows, ...feedRows];
  }, [tasks.data, feed.data]);

  const scopedRows = rows.filter((row) => inProjectScope(scope, row.projectId));
  const scopedTasks = (tasks.data ?? []).filter((issue) => inProjectScope(scope, issue.projectId));
  return {
    projects: projectList,
    agents: agents.data ?? [],
    rows,
    scopedRows,
    hiddenCount: rows.length - scopedRows.length,
    scopedTasks,
    scope,
    toggle,
    clear,
    loading: projects.isLoading || feed.isLoading || tasks.isLoading,
  };
}

type CockpitData = ReturnType<typeof useCockpitData>;

export function Cockpit() {
  const { selectedCompanyId } = useCompany();
  const { view = "deck" } = useParams<{ view?: string }>();
  if (!selectedCompanyId) return null;
  return <CockpitShell companyId={selectedCompanyId} view={view} />;
}

function CockpitShell({ companyId, view }: { companyId: string; view: string }) {
  const data = useCockpitData(companyId);
  const railItem = (to: string, label: string, icon: ReactNode, badge?: number) => (
    <NavLink
      to={to}
      end
      aria-label={label}
      className={({ isActive }) =>
        cn("relative grid h-11 w-11 place-items-center rounded-lg text-muted-foreground", isActive && "bg-accent text-foreground")
      }
    >
      {icon}
      {badge ? (
        <span className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-xs font-semibold text-primary-foreground">
          {badge}
        </span>
      ) : null}
    </NavLink>
  );
  return (
    <div
      className="fixed inset-0 z-50 flex bg-background text-foreground"
      style={{ paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)" }}
    >
      <nav className="flex w-14 shrink-0 flex-col items-center gap-0.5 border-r border-border py-2">
        <Link
          to="/cockpit"
          aria-label="Project scope"
          className="mb-1.5 flex h-11 w-11 flex-col items-center justify-center rounded-lg bg-accent text-foreground"
        >
          <Layers className="h-4 w-4" />
          <span className="pt-0.5 font-mono text-xs leading-none">
            {data.scope.length ? `${data.scope.length}/${data.projects.length}` : "All"}
          </span>
        </Link>
        {railItem("/cockpit", "Deck", <Gauge className="h-5 w-5" />)}
        {railItem("/cockpit/inbox", "Needs you", <Inbox className="h-5 w-5" />, data.scopedRows.length)}
        {railItem("/cockpit/tasks", "Tasks", <Columns3 className="h-5 w-5" />)}
        <div className="flex-1" />
        <Link to="/dashboard" aria-label="Leave cockpit" className="grid h-11 w-11 place-items-center rounded-lg text-muted-foreground">
          <X className="h-5 w-5" />
        </Link>
      </nav>
      <main className="min-w-0 flex-1" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        {view === "inbox" ? <InboxView companyId={companyId} data={data} /> : view === "tasks" ? <TasksView data={data} /> : <DeckView companyId={companyId} data={data} />}
      </main>
    </div>
  );
}

function HiddenLine({ count, what }: { count: number; what: string }) {
  if (!count) return null;
  return (
    <div className="flex items-center gap-1 border-t border-border px-3 py-1.5 text-xs text-muted-foreground">
      <EyeOff className="h-3.5 w-3.5" />
      {count} {what} in other projects
    </div>
  );
}

function DeckView({ companyId, data }: { companyId: string; data: CockpitData }) {
  const summary = useQuery({ queryKey: queryKeys.dashboard(companyId), queryFn: () => dashboardApi.summary(companyId) });
  const needsByProject = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of data.rows) if (row.projectId) counts.set(row.projectId, (counts.get(row.projectId) ?? 0) + 1);
    return counts;
  }, [data.rows]);
  const tasksByProject = useMemo(() => {
    const counts = new Map<string, number>();
    for (const issue of data.scopedTasks) if (issue.projectId) counts.set(issue.projectId, (counts.get(issue.projectId) ?? 0) + 1);
    return counts;
  }, [data.scopedTasks]);
  const shown = data.scope.length ? data.projects.filter((p) => data.scope.includes(p.id)) : data.projects;
  const costs = summary.data?.costs;
  const agents = [...data.agents].sort((a, b) => Number(b.status === "running") - Number(a.status === "running"));

  return (
    <div className="flex h-full flex-col gap-2 p-2">
      <div className="flex shrink-0 gap-1 overflow-x-auto">
        <button
          type="button"
          onClick={data.clear}
          className={cn("h-12 shrink-0 rounded-lg border px-3 text-xs", data.scope.length ? "border-border text-muted-foreground" : "border-foreground bg-accent")}
        >
          All
        </button>
        {data.projects.map((project) => {
          const on = data.scope.includes(project.id);
          const need = needsByProject.get(project.id) ?? 0;
          return (
            <button
              key={project.id}
              type="button"
              aria-pressed={on}
              onClick={() => data.toggle(project.id)}
              className={cn(
                "flex h-12 w-28 shrink-0 flex-col justify-between rounded-lg border px-2 py-1 text-left",
                on ? "border-foreground bg-accent" : "border-border text-muted-foreground",
              )}
            >
              <span className="w-full truncate text-xs">{project.name}</span>
              <span className="text-xs">{need ? <span className="font-mono text-foreground">{need} need you</span> : "clear"}</span>
            </button>
          );
        })}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-5 gap-2">
        <section className="col-span-3 min-h-0 overflow-y-auto rounded-lg border border-border px-2.5 py-1.5">
          <div className="pb-1 text-xs text-muted-foreground">
            Agents · {agents.filter((a) => a.status === "running").length} running
          </div>
          {agents.map((agent) => (
            <AgentLine key={agent.id} agent={agent} />
          ))}
        </section>
        <div className="col-span-2 flex min-h-0 flex-col gap-2">
          {costs ? (
            <section className="rounded-lg border border-border px-2.5 py-2">
              <div className="flex items-baseline text-xs text-muted-foreground">
                <span>Spend this month</span>
                <span className="ml-auto font-mono text-sm text-foreground">{formatCents(costs.monthSpendCents)}</span>
                {costs.monthBudgetCents > 0 ? <span className="pl-1 font-mono">/ {formatCents(costs.monthBudgetCents)}</span> : null}
              </div>
              {costs.monthBudgetCents > 0 ? (
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, costs.monthUtilizationPercent)}%` }} />
                </div>
              ) : null}
            </section>
          ) : null}
          <section className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-border px-2.5 py-1.5 text-sm">
            <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 pb-1 text-xs text-muted-foreground">
              <span>{data.scope.length ? "In scope" : "Projects"}</span>
              <span>Needs you</span>
              <span>Open</span>
            </div>
            {shown.map((project) => (
              <div key={project.id} className="grid grid-cols-[1fr_auto_auto] gap-x-3 border-b border-border py-1 last:border-0">
                <span className="truncate">{project.name}</span>
                <span className="w-14 text-right font-mono">{needsByProject.get(project.id) ?? 0}</span>
                <span className="w-10 text-right font-mono text-muted-foreground">{tasksByProject.get(project.id) ?? 0}</span>
              </div>
            ))}
            <HiddenLine count={data.hiddenCount} what="need you" />
          </section>
        </div>
      </div>
    </div>
  );
}

function AgentLine({ agent }: { agent: Agent }) {
  return (
    <Link to={agentUrl(agent)} className="flex items-center gap-2 border-b border-border py-1 text-sm last:border-0">
      <span className={cn("h-2 w-2 shrink-0 rounded-full", agent.status === "running" ? "bg-primary" : agent.status === "error" ? "bg-destructive" : "bg-muted")} />
      <span className="w-28 truncate font-medium">{agent.name}</span>
      <span className="flex-1 truncate text-muted-foreground">{agent.status.replace("_", " ")}</span>
      <span className="font-mono text-xs text-muted-foreground">{formatCents(agent.spentMonthlyCents)}</span>
    </Link>
  );
}

function InboxView({ companyId, data }: { companyId: string; data: CockpitData }) {
  const [kind, setKind] = useState<Kind | "all">("all");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const rows = kind === "all" ? data.scopedRows : data.scopedRows.filter((row) => row.kind === kind);
  const selected = rows.find((row) => row.key === selectedKey) ?? rows[0] ?? null;
  const kinds = (Object.keys(KIND_LABEL) as Kind[]).filter((k) => data.scopedRows.some((row) => row.kind === k));

  return (
    <div className="grid h-full grid-cols-5">
      <div className="col-span-2 flex min-h-0 flex-col border-r border-border">
        <div className="flex shrink-0 gap-1 overflow-x-auto px-2 py-1.5 text-xs">
          {(["all", ...kinds] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              className={cn("h-6 shrink-0 rounded-full px-2.5", kind === k ? "bg-foreground text-background" : "bg-muted text-muted-foreground")}
            >
              {k === "all" ? "All" : KIND_LABEL[k]} {k === "all" ? data.scopedRows.length : data.scopedRows.filter((row) => row.kind === k).length}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-1">
          {rows.length === 0 && !data.loading ? <p className="p-3 text-sm text-muted-foreground">Nothing needs you here.</p> : null}
          {rows.map((row) => (
            <button
              key={row.key}
              type="button"
              onClick={() => setSelectedKey(row.key)}
              className={cn("flex w-full items-start gap-2 rounded-md px-2 py-1 text-left", selected?.key === row.key && "bg-accent")}
            >
              <span className="mt-0.5 shrink-0">{KIND_ICON[row.kind]}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">
                  {row.kind === "blocked" ? row.issue.title : row.item.subject.title ?? row.item.whyNow}
                </span>
                <span className="flex gap-1.5 text-xs text-muted-foreground">
                  <span className="font-mono">{row.kind === "blocked" ? row.issue.identifier : row.item.relatedIssue?.identifier ?? KIND_LABEL[row.kind]}</span>
                  <span className="ml-auto font-mono">{timeAgo(row.at)}</span>
                </span>
              </span>
            </button>
          ))}
        </div>
        <HiddenLine count={data.hiddenCount} what="more" />
      </div>
      <div className="col-span-3 min-h-0 overflow-y-auto p-3">
        {selected?.kind === "blocked" ? <BlockedDetail companyId={companyId} issue={selected.issue} /> : null}
        {selected && selected.kind !== "blocked" ? <AttentionDetail companyId={companyId} item={selected.item} agents={data.agents} /> : null}
      </div>
    </div>
  );
}

function BlockedDetail({ companyId, issue }: { companyId: string; issue: Issue }) {
  const queryClient = useQueryClient();
  const unblock = useMutation({
    mutationFn: () => issuesApi.update(issue.id, { status: "todo" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.issues.list(companyId) }),
  });
  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <StatusIcon status="blocked" />
        <span>Blocked on you</span>
        <span className="font-mono">{issue.identifier}</span>
        <span className="font-mono">· {timeAgo(String(issue.updatedAt))}</span>
      </div>
      <h2 className="text-sm font-semibold leading-snug">{issue.title}</h2>
      {issue.description ? (
        <p className="line-clamp-6 whitespace-pre-wrap rounded-md border border-border p-2 text-sm text-muted-foreground">{issue.description}</p>
      ) : null}
      <div className="flex-1" />
      <div className="grid grid-cols-2 gap-2">
        <Button asChild variant="outline">
          <Link to={issueUrl(issue)}>Open task</Link>
        </Button>
        <Button disabled={unblock.isPending} onClick={() => unblock.mutate()}>
          {unblock.isPending ? "Unblocking…" : "Done, unblock it"}
        </Button>
      </div>
      {unblock.error ? <p className="text-xs text-destructive">{describeError(unblock.error).body}</p> : null}
    </div>
  );
}

function AttentionDetail({ companyId, item, agents }: { companyId: string; item: AttentionItem; agents: Agent[] }) {
  const { data: session } = useQuery({ queryKey: queryKeys.auth.session, queryFn: () => authApi.getSession() });
  const closeActions = useAttentionCloseActions(companyId);
  const agentMap = useMemo(() => new Map(agents.map((agent) => [agent.id, agent])), [agents]);
  return (
    <AttentionQueueRow
      item={item}
      companyId={companyId}
      expanded
      onToggleExpand={() => undefined}
      onDismiss={(card) => closeActions.close({ item: card, mode: "archive" })}
      agentMap={agentMap}
      agents={agents}
      currentUserId={session?.user?.id ?? session?.session?.userId ?? null}
    />
  );
}

function TasksView({ data }: { data: CockpitData }) {
  const lanes = LANES.map((status) => {
    const cards = data.scopedTasks.filter((issue) => issue.status === status);
    if (status === "blocked") cards.sort((a, b) => Number(isBlockedOnBoard(b)) - Number(isBlockedOnBoard(a)));
    return { status, cards };
  });
  return (
    <div className="flex h-full snap-x gap-2 overflow-x-auto p-2">
      {lanes.map(({ status, cards }) => (
        <section key={status} className="flex w-1/3 min-w-56 shrink-0 snap-start flex-col rounded-lg border border-border">
          <div className="flex items-center gap-2 px-2 py-1.5 text-xs font-semibold">
            <StatusIcon status={status} />
            {LANE_LABEL[status]}
            <span className="ml-auto font-mono font-normal text-muted-foreground">{cards.length}</span>
          </div>
          <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-1.5 pb-1.5">
            {cards.map((issue) => (
              <Link key={issue.id} to={issueUrl(issue)} className="block rounded-md bg-muted px-2 py-1.5">
                <span className="block text-xs font-medium leading-snug">{issue.title}</span>
                <span className="flex gap-1.5 pt-0.5 text-xs text-muted-foreground">
                  <span className="font-mono">{issue.identifier}</span>
                  {status === "blocked" && !isBlockedOnBoard(issue) ? <span>waiting on another task</span> : null}
                  <span className="ml-auto font-mono">{timeAgo(String(issue.updatedAt))}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

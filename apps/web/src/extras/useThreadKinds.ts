import type { Project, SidebarThreadSummary } from "../types";
import { useProjects, useServerConfigs } from "../state/entities";
import { namesWork, threadKind, type ThreadKind } from "./evening.logic";

export function projectKind(project: Project | null, machine: string | null) {
  return threadKind({
    workspaceRoot: project?.workspaceRoot ?? "",
    repositoryKey:
      project?.repositoryIdentity?.origin?.canonicalKey ??
      project?.repositoryIdentity?.canonicalKey ??
      null,
    machine,
  });
}

export function classifyThread(thread: SidebarThreadSummary, kind: ThreadKind): ThreadKind {
  if (kind !== "personal") return kind;
  return namesWork({
    title: thread.title,
    pullRequestRepositories: [thread.linkedPullRequest, ...thread.pullRequests].flatMap((link) =>
      link ? [link.repository] : [],
    ),
  })
    ? "work"
    : kind;
}

export function useThreadKinds() {
  const projects = useProjects();
  const configs = useServerConfigs();
  const kinds = new Map(
    projects.map((project) => [
      `${project.environmentId}:${project.id}`,
      projectKind(project, configs.get(project.environmentId)?.environment.label ?? null),
    ]),
  );
  return (thread: SidebarThreadSummary) =>
    classifyThread(thread, kinds.get(`${thread.environmentId}:${thread.projectId}`) ?? "personal");
}

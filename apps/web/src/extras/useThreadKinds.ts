import { useProjects, useServerConfigs } from "../state/entities";
import { namesWork, threadKind, type ThreadKind } from "./evening.logic";

/** Tells which world a thread belongs to. */
export function useThreadKinds(): (thread: {
  readonly environmentId: string;
  readonly projectId: string;
  readonly title: string;
  readonly linkedPullRequest?: { readonly repository: string } | null | undefined;
  readonly pullRequests?: ReadonlyArray<{ readonly repository: string }> | undefined;
}) => ThreadKind {
  const projects = useProjects();
  const configs = useServerConfigs();
  const machines = new Map(
    [...configs].map(([id, config]) => [String(id), config.environment.label]),
  );
  const kinds = new Map(
    projects.map((project) => [
      `${project.environmentId}:${project.id}`,
      threadKind({
        workspaceRoot: project.workspaceRoot,
        repositoryKey:
          project.repositoryIdentity?.origin?.canonicalKey ??
          project.repositoryIdentity?.canonicalKey ??
          null,
        machine: machines.get(project.environmentId) ?? null,
      }),
    ]),
  );
  return (thread) => {
    const kind = kinds.get(`${thread.environmentId}:${thread.projectId}`) ?? "personal";
    return kind === "personal" &&
      namesWork({
        title: thread.title,
        pullRequestRepositories: [thread.linkedPullRequest, ...(thread.pullRequests ?? [])].flatMap(
          (link) => (link ? [link.repository] : []),
        ),
      })
      ? "work"
      : kind;
  };
}

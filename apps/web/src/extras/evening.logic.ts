import type { TodayMode } from "./extrasStore";

const MORNING_HOUR = 7;
const DAY_MS = 86_400_000;

export interface EveningPhase {
  /** Work threads fade. */
  readonly rest: boolean;
  /** 0 normal, 1 warm paper from 21:00, 2 deeper from 23:30. Both end at 07:00. */
  readonly warm: 0 | 1 | 2;
}

/** The day a moment belongs to. It turns at 07:00, so 1 am still counts as the evening before. */
export function extrasDay(now: Date): string {
  const shifted = new Date(now);
  shifted.setHours(shifted.getHours() - MORNING_HOUR);
  return `${shifted.getFullYear()}-${shifted.getMonth() + 1}-${shifted.getDate()}`;
}

export function eveningPhase(
  now: Date,
  settings: {
    readonly fadeHour: number;
    readonly today: { readonly day: string; readonly mode: TodayMode };
  },
): EveningPhase {
  const mode = settings.today.day === extrasDay(now) ? settings.today.mode : "auto";
  if (mode === "late") return { rest: false, warm: 0 };
  const minutes = now.getHours() * 60 + now.getMinutes();
  const night = minutes < MORNING_HOUR * 60;
  const warm = night || minutes >= 23 * 60 + 30 ? 2 : minutes >= 21 * 60 ? 1 : 0;
  const weekend = now.getDay() === 0 || now.getDay() === 6;
  const rest = mode === "off" || weekend || night || minutes >= settings.fadeHour * 60;
  return { rest, warm };
}

export type ThreadKind = "work" | "personal" | "own";

/** Which world a thread belongs to, from its project and the Mac it runs on. */
export function threadKind(project: {
  readonly workspaceRoot: string;
  readonly repositoryKey: string | null;
  readonly machine: string | null;
}): ThreadKind {
  const repository = project.repositoryKey?.toLowerCase() ?? "";
  if (
    /office/i.test(project.machine ?? "") ||
    /\/work(-|\/)/.test(repository) ||
    /\/Coding\/work(-|\/|$)/i.test(project.workspaceRoot)
  ) {
    return "work";
  }
  return repository.includes("/personal/") || /\/Coding\//.test(project.workspaceRoot)
    ? "own"
    : "personal";
}

/** Work done outside a work repository, mostly in the vault: a linked work pull request or a work name. */
export function namesWork(thread: {
  readonly title: string;
  readonly pullRequestRepositories: ReadonlyArray<string>;
}): boolean {
  return (
    thread.pullRequestRepositories.some((repository) => /(^|\/)work-/i.test(repository)) ||
    /\b(work|TASK-\w+)\b/i.test(thread.title)
  );
}

/** Monday 00:00 of the week `now` is in, in local time. */
export function weekStart(now: Date): number {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start.getTime();
}

export const dayIndex = (at: number, start: number) => Math.round((midnight(at) - start) / DAY_MS);

function midnight(at: number): number {
  return new Date(at).setHours(0, 0, 0, 0);
}

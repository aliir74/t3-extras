import { MessageId, type RunId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2Run } from "@t3tools/contracts/orchestrationV2";
import type { TimelineEntry } from "../session-logic";
import { splitGeneratedImages } from "./generatedImages.logic";

const titles = [
  "> [!CAUTION]\n> **Went wrong**",
  "> [!WARNING]\n> **Needs your yes**",
  "> [!IMPORTANT]\n> **Your call**",
  "> [!NOTE]\n> **Open**",
  "> [!TIP]\n> **Done**",
];

type Answer = Extract<TimelineEntry, { kind: "message" }>;
type Runs = readonly Pick<OrchestrationV2Run, "id" | "status">[];
const join = (...parts: string[]) => parts.filter(Boolean).join("\n\n");

function inFence(text: string) {
  let fence = "";
  for (const match of text.matchAll(/^ {0,3}(`{3,}|~{3,})(.*)$/gm)) {
    if (!fence) fence = match[1]!;
    else if (match[1]!.startsWith(fence) && !match[2]!.trim()) fence = "";
  }
  return !!fence;
}

// Buffer an ambiguous final quote only until it diverges from a known title.
// In particular a signed draft starting with [!NOTE] must stream normally.
export function splitStatus(text: string, streaming = false) {
  if (!text.includes("> [!") && !(streaming && /> *\[?\s*$/.test(text))) return null;
  const generated = splitGeneratedImages(text);
  const trimmed = (generated?.body ?? text).trimEnd().replaceAll("\r\n", "\n");
  const line = trimmed.slice(trimmed.lastIndexOf("\n") + 1);
  const partialMarker =
    streaming && ("~~no-visual:".startsWith(line.toLowerCase()) || /^~~no-visual:/i.test(line));
  const content =
    partialMarker || /^~~no-visual:.+~~$/i.test(line)
      ? trimmed.slice(0, -line.length).trimEnd()
      : trimmed;
  const parts = content.split(/\n[ \t]*\n+|\n(?=> \[!)/);
  let start = parts.length;
  while (start) {
    const part = parts[start - 1]!;
    const partial = streaming && start === parts.length;
    if (partial && titles.some((title) => title.startsWith(part))) {
      start--;
      continue;
    }
    const lines = part.split("\n");
    if (
      !titles.includes(lines.slice(0, 2).join("\n")) ||
      !lines.slice(2).every((line) => line.startsWith(">")) ||
      (!partial && !lines.some((line) => /^> (?:-|\d+\.) \S/.test(line)))
    )
      break;
    start--;
  }
  if (start === parts.length) return null;
  let offset = content.length;
  for (let i = parts.length - 1; i >= start; i--) {
    const part = parts[i]!;
    offset = content.lastIndexOf(part, offset - part.length);
  }
  const before = content.slice(0, offset).trimEnd();
  if (inFence(before)) return null;
  const marker = trimmed.slice(content.length).trim();
  return {
    body: join(before, marker, generated?.images ?? ""),
    marker,
    bars: parts.slice(start).join("\n\n"),
  };
}

function eligible(item: Answer["projectedItem"]) {
  return (
    item?.visibility !== "inherited" &&
    item?.item.type === "assistant_message" &&
    item.item.delivery !== "async"
  );
}

// Deltas can bypass timeline projection entirely and only wake the mounted row.
export function streamingBody(text: string, item: Answer["projectedItem"]) {
  return eligible(item) ? (splitStatus(text, true)?.body ?? text) : text;
}

const parsed = new WeakMap<Answer, ReturnType<typeof splitStatus>>();
function statusFor(answer: Answer) {
  if (!parsed.has(answer))
    parsed.set(answer, splitStatus(answer.message.text, answer.message.streaming));
  return parsed.get(answer);
}

// Item completion comes BEFORE Stop hooks. Only the enclosing run can release a
// footer. Derive it from immutable history so switching threads or reconnecting
// during a retry needs no private queue, timer, provider name or hook label.
export function withClosingStatus(
  entries: readonly TimelineEntry[],
  runs: Runs,
): readonly TimelineEntry[] {
  const completed = new Set(runs.filter((run) => run.status === "completed").map((run) => run.id));
  const pending = new Map<RunId, { source: Answer; target: Answer; panel?: TimelineEntry }>();
  let edits: Map<TimelineEntry, TimelineEntry | null> | undefined;
  const inserts = new Map<TimelineEntry, Answer>();
  function replace(answer: Answer, text: string) {
    if (answer.message.text === text) return;
    edits ??= new Map();
    edits.set(
      answer,
      text || answer.message.attachments?.length || answer.message.streaming
        ? { ...answer, message: { ...answer.message, text } }
        : null,
    );
  }
  function release() {
    for (const [id, { source, target, panel }] of pending) {
      if (
        !completed.has(id) ||
        source.message.streaming ||
        source.projectedItem?.item.status !== "completed" ||
        target.message.streaming ||
        target.projectedItem?.item.status !== "completed"
      )
        continue;
      const status = statusFor(source)!;
      if (panel) {
        // A correction can end with a render and no further assistant text.
        const messageId = MessageId.make(source.id + ":closing-status");
        inserts.set(panel, {
          id: messageId,
          kind: "message",
          createdAt: panel.createdAt,
          message: {
            id: messageId,
            runId: id,
            role: "assistant",
            streaming: false,
            createdAt: panel.createdAt,
            updatedAt: panel.createdAt,
            text: status.bars,
          },
        });
      } else if (target === source) {
        if (status.marker) replace(source, join(status.body, status.bars));
        else edits?.delete(source);
      } else {
        replace(target, join(target.message.text.trimEnd(), status.bars));
      }
    }
    pending.clear();
  }
  for (const entry of entries) {
    if (entry.kind === "message" && entry.message.role === "user") {
      if (
        pending.size &&
        entry.message.inputIntent !== "steer" &&
        entry.message.inputIntent !== "promoted_queued_to_steer"
      )
        release();
      continue;
    }
    if (entry.kind === "html-render" || entry.kind === "mcp-app" || entry.kind === "home-widget") {
      const group = entry.runId && pending.get(entry.runId);
      if (group) group.panel = entry;
      continue;
    }
    if (
      entry.kind !== "message" ||
      entry.message.role !== "assistant" ||
      !eligible(entry.projectedItem)
    )
      continue;
    const id = entry.message.runId;
    if (id === null) continue;
    const status = statusFor(entry);
    if (status) {
      replace(entry, status.body);
      pending.set(id, { source: entry, target: entry });
    } else {
      const group = pending.get(id);
      if (group) pending.set(id, { source: group.source, target: entry });
    }
  }
  release();
  if (!edits?.size && !inserts.size) return entries;
  const result: TimelineEntry[] = [];
  for (const entry of entries) {
    const next = edits?.get(entry);
    if (next !== null) result.push(next ?? entry);
    const footer = inserts.get(entry);
    if (footer) result.push(footer);
  }
  return result;
}

// oxlint-disable t3code/no-untranslated-copy -- the optional desktop extras use English labels
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { assistantCitationsToPlainText } from "@t3tools/shared/assistantCitations";
import { replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import * as DateTime from "effect/DateTime";

import { markdownPlainText } from "../components/chat/timelineMinimapItems";
import { revealTimelineMessage } from "../speech/readAloudHighlight";
import { cn } from "../lib/utils";
import { useThreadHistory, useTimelineVisibleTurnItems } from "../state/entities";
import { threadEnvironment } from "../state/threads";
import { useAtomCommand } from "../state/use-atom-command";
import { useExtraOn } from "./extrasStore";
import { spineLabel, spineNodes } from "./spine.logic";

/** The turning points of a long thread, under its brief. A click goes to that message. */
export function StorySpine({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  return useExtraOn("spine") ? <Spine threadRef={threadRef} /> : null;
}

const plain = (text: string) =>
  markdownPlainText(
    assistantCitationsToPlainText(
      replaceComposerContextReferences(text.slice(0, 1_500), (reference) => reference.label),
    ),
    { escapeHtml: true, singleTilde: false },
  );

function stamp(at: number): string {
  const date = new Date(at);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function Spine({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const items = useTimelineVisibleTurnItems(threadRef);
  const messages = items.flatMap(({ item }) =>
    // Another thread's or a schedule's message is not a user prompt.
    item.type === "user_message" && !item.senderThreadId && !item.scheduledTaskId
      ? [{ id: item.messageId, text: plain(item.text), at: timeOf(item) }]
      : [],
  );
  // A long thread opens on its latest part only, so its story can start further back.
  const history = useThreadHistory(threadRef);
  const loadEarlier = useAtomCommand(threadEnvironment.loadEarlierHistory, {
    label: "load earlier thread history",
    reportFailure: false,
  });
  const nodes = spineNodes(messages.filter((message) => message.text !== ""));
  if (nodes.length === 0 && !history.hasMoreHistory) return null;
  const threadKey = scopedThreadKey(threadRef);
  return (
    <nav
      aria-label="Story of this thread"
      data-x-story-spine
      className="dropdown-glass mt-2 shrink-0 rounded-2xl px-3 py-2.5"
    >
      {history.hasMoreHistory ? (
        <button
          type="button"
          disabled={history.loading}
          onClick={() =>
            void loadEarlier({
              environmentId: threadRef.environmentId,
              input: { threadId: threadRef.threadId },
            })
          }
          className="mb-0.5 w-full cursor-pointer rounded-md py-1 ps-4 text-start text-xs text-muted-foreground hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset disabled:cursor-default"
        >
          {history.loading ? "Loading the earlier part…" : "Show the earlier part"}
        </button>
      ) : null}
      <ol>
        {nodes.map((node, index) => {
          const last = index === nodes.length - 1;
          return (
            <li key={node.id} className="relative ps-4">
              {last ? null : (
                <span aria-hidden className="absolute start-[3px] top-3 -bottom-1 w-px bg-border" />
              )}
              <span
                aria-hidden
                className={cn(
                  "absolute start-0 top-2 size-[7px] rounded-full",
                  last ? "bg-primary" : "bg-muted-foreground/50",
                )}
              />
              <button
                type="button"
                onClick={() => revealTimelineMessage(`${threadKey}:${node.id}`)}
                className="flex w-full cursor-pointer items-baseline gap-2 rounded-md py-1 text-start text-xs hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
              >
                <span className="line-clamp-2 min-w-0 flex-1">{spineLabel(node.text)}</span>
                <span className="shrink-0 text-2xs text-muted-foreground">{stamp(node.at)}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function timeOf(item: {
  readonly startedAt?: DateTime.Utc | null;
  readonly updatedAt: DateTime.Utc;
}): number {
  return DateTime.toEpochMillis(item.startedAt ?? item.updatedAt);
}

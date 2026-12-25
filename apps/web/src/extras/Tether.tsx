// oxlint-disable t3code/no-untranslated-copy -- the optional desktop extras use English labels
import {
  parseScopedThreadKey,
  scopedThreadKey,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useNavigate } from "@tanstack/react-router";
import { AnchorIcon, CornerUpLeftIcon, XIcon } from "lucide-react";
import { useEffect } from "react";
import { create } from "zustand";

import { Button } from "../components/ui/button";
import { getDocumentActivity, subscribeDocumentActivity } from "../lib/documentActivity";
import { cn } from "../lib/utils";
import { useThreadShell } from "../state/entities";
import { buildThreadRouteParams } from "../threadRoutes";
import { useExtraOn } from "./extrasStore";
import { cut, IDLE_TETHER, look, visit, type Tether } from "./tether.logic";

const useTether = create<Tether>()(() => IDLE_TETHER);

const isLooking = () => {
  const activity = getDocumentActivity();
  return activity.visible && activity.focused;
};

/** The strip under the chat header that leads back to the thread you drifted from. */
export function TetherStrip({ threadRef }: { readonly threadRef: ScopedThreadRef | null }) {
  const on = useExtraOn("tether");
  return on && threadRef ? <Strip threadKey={scopedThreadKey(threadRef)} /> : null;
}

function Strip({ threadKey }: { readonly threadKey: string }) {
  const { anchor, hops, leftAt } = useTether();
  const ref = anchor === null ? null : parseScopedThreadKey(anchor);
  const thread = useThreadShell(ref);
  const navigate = useNavigate();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records which thread the window shows, and for how long, in a store that outlives it
  useEffect(() => {
    const follow = () => useTether.setState((tether) => look(tether, isLooking(), Date.now()));
    follow();
    useTether.setState((tether) => visit(tether, threadKey, Date.now()));
    return subscribeDocumentActivity(follow);
  }, [threadKey]);

  if (ref === null || thread === null || hops === 0 || anchor === threadKey) return null;
  if (thread.settledOverride === "settled" || thread.archivedAt !== null) return null;
  const far = hops >= 3;
  return (
    <div
      data-x-tether-strip
      className={cn(
        "flex h-8 shrink-0 items-center gap-2 border-b px-4 text-xs",
        far ? "border-warning/40 bg-warning/10" : "border-border bg-muted/50",
      )}
    >
      <AnchorIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 truncate font-medium">{thread.title}</span>
      <span className="shrink-0 text-muted-foreground">
        left at {new Date(leftAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} ·{" "}
        {hops === 1 ? "1 hop" : `${hops} hops`}
      </span>
      <Button
        size="xs"
        variant="ghost"
        className="ms-auto shrink-0"
        onClick={() =>
          void navigate({
            to: "/$environmentId/$threadId",
            params: buildThreadRouteParams(scopeThreadRef(ref.environmentId, ref.threadId)),
          })
        }
      >
        <CornerUpLeftIcon aria-hidden className="size-3.5" />
        Go back
      </Button>
      <Button
        size="icon-xs"
        variant="ghost"
        aria-label="Let go of this thread"
        onClick={() => useTether.setState(cut)}
      >
        <XIcon aria-hidden className="size-3.5" />
      </Button>
    </div>
  );
}

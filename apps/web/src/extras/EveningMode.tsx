import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useLayoutEffect } from "react";

import { useShownThreadRouteTarget } from "../hooks/useShownThreadRouteTarget";
import { useQuietThreadShells } from "../state/entities";
import { eveningPhase } from "./evening.logic";
import { useMinute } from "./extrasClock";
import { useExtras } from "./extrasStore";
import { useThreadKinds } from "./useThreadKinds";

export function useEveningPhase() {
  const now = useMinute();
  const on = useExtras((state) => state.on.evening);
  const fadeHour = useExtras((state) => state.fadeHour);
  const today = useExtras((state) => state.today);
  return on ? eveningPhase(now, { fadeHour, today }) : { rest: false, warm: 0 as const };
}

/** Warms the page and fades work rows. The open thread and any that waits on the user stay sharp. */
export function EveningMode() {
  const { rest, warm } = useEveningPhase();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the warm colours live on <html>, outside React
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (warm > 0) root.setAttribute("data-x-warm", String(warm));
    return () => root.removeAttribute("data-x-warm");
  }, [warm]);
  return rest ? <RestedRows /> : null;
}

function RestedRows() {
  const threads = useQuietThreadShells();
  const kindOf = useThreadKinds();
  const { shownTarget } = useShownThreadRouteTarget();
  const open = shownTarget?.kind === "server" ? scopedThreadKey(shownTarget.threadRef) : null;
  const selectors = threads.flatMap((thread) => {
    if (kindOf(thread) !== "work") return [];
    if (thread.hasPendingApprovals || thread.hasPendingUserInput) return [];
    const key = scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
    return key === open ? [] : [`[data-thread-item="${CSS.escape(key)}"]`];
  });
  if (selectors.length === 0) return null;
  return (
    <style>{`:is(${selectors.join(",")}):not(:hover,:focus-within){opacity:.32}
:is(${selectors.join(",")}){transition:opacity .25s}`}</style>
  );
}

import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { isListedThreadLineage } from "@t3tools/contracts/orchestrationV2";
import { useEffect, useRef } from "react";

import { Tooltip, TooltipTrigger, TooltipPopup } from "../components/ui/tooltip";
import { useAllEnvironmentProjectSnapshotsReady, useQuietThreadShells } from "../state/entities";
import { useMinute } from "./extrasClock";
import { layoutCloth, weave } from "./kilim.logic";
import { useKilimStore } from "./kilimStore";
import { paintKilim } from "./paintKilim";
import { useThreadKinds } from "./useThreadKinds";

export function Kilim() {
  const now = useMinute();
  const threads = useQuietThreadShells();
  const kindOf = useThreadKinds();
  const ready = useAllEnvironmentProjectSnapshotsReady();
  const cloth = useKilimStore((state) => state.cloth);
  const canvas = useRef<HTMLCanvasElement>(null);

  const seen = threads
    .filter((thread) => isListedThreadLineage(thread.lineage))
    .map((thread) => ({
      key: scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
      weft:
        thread.settledOverride === "settled" && thread.settledAt !== null
          ? {
              at: Date.parse(thread.settledAt),
              kind: kindOf(thread),
              merged: thread.pullRequests.some((link) => link.snapshot?.state === "merged"),
            }
          : null,
    }));
  const next = ready ? weave(cloth, seen, now) : cloth;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the week's cloth in localStorage after the thread list drops older rows
  useEffect(() => {
    if (next !== useKilimStore.getState().cloth) useKilimStore.setState({ cloth: next });
  }, [next]);

  const { pattern, today, merged, work, personal, own } = layoutCloth(next, now);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- redraw the canvas only when the pattern or thread counts change
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (context) paintKilim(context, { pattern, today, merged, work, personal, own });
  }, [pattern, today, merged, work, personal, own]);

  const description = `${pattern} · ${today} finished today · ${work + personal + own} this week (${work} work, ${personal} personal, ${own} side projects) · ${merged} with merged PRs`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <canvas
            ref={canvas}
            width={864}
            height={252}
            role="img"
            aria-label={description}
            data-x-kilim-cloth
            className="mb-1 block w-full max-h-24 shrink-0 object-contain"
          />
        }
      />
      <TooltipPopup>{description}</TooltipPopup>
    </Tooltip>
  );
}

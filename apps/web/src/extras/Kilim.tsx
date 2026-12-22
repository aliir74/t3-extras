// oxlint-disable t3code/no-untranslated-copy -- a personal build with one reader, in English
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { isListedThreadLineage } from "@t3tools/contracts";
import { useEffect, useId } from "react";

import { useAllEnvironmentProjectSnapshotsReady, useQuietThreadShells } from "../state/entities";
import type { ThreadKind } from "./evening.logic";
import { useMinute } from "./extrasClock";
import { layoutCloth, weave } from "./kilim.logic";
import { useKilimStore } from "./kilimStore";
import { useThreadKinds } from "./useThreadKinds";

const WIDTH = 240;
const YARN: Record<ThreadKind, { readonly base: string; readonly motif: string }> = {
  work: { base: "#5856d6", motif: "#a9a8f0" },
  personal: { base: "#00a99d", motif: "#8fe3dc" },
  own: { base: "#e8437f", motif: "#ffb3cd" },
};
const MERGED_YARN = "#ffd98a";
const KINDS = Object.keys(YARN) as ThreadKind[];

/** Each finished thread is one row of cloth. A merged pull request weaves diamonds. */
export function Kilim() {
  const now = useMinute();
  const threads = useQuietThreadShells();
  const kindOf = useThreadKinds();
  const ready = useAllEnvironmentProjectSnapshotsReady();
  const cloth = useKilimStore((state) => state.cloth);
  const id = useId();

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

  const { rows, height } = layoutCloth(next, now);
  const fringe = 7;
  const total = fringe + Math.max(height, 5);
  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${total}`}
      preserveAspectRatio="none"
      height={total}
      role="img"
      aria-label="Threads finished this week, woven as a cloth"
      data-x-kilim-cloth
      className="mb-1 block w-full shrink-0"
    >
      <defs>
        {KINDS.map((kind) => (
          <g key={kind}>
            <pattern id={`${id}-${kind}-teeth`} width="8" height="6" patternUnits="userSpaceOnUse">
              <path d="M0 6 4 1.5 8 6Z" fill={YARN[kind].motif} />
            </pattern>
            <pattern
              id={`${id}-${kind}-diamonds`}
              width="12"
              height="6"
              patternUnits="userSpaceOnUse"
            >
              <path d="M6 .4 10.5 3 6 5.6 1.5 3Z" fill={MERGED_YARN} />
            </pattern>
          </g>
        ))}
        <pattern id={`${id}-warp`} width="4" height="4" patternUnits="userSpaceOnUse">
          <path d="M2 0V4" stroke="currentColor" strokeWidth=".8" />
        </pattern>
      </defs>
      <rect width={WIDTH} height={total} fill={`url(#${id}-warp)`} className="text-foreground/20" />
      {rows.map((row) => (
        <g key={row.key} transform={`translate(0 ${fringe + row.y})`} opacity={row.today ? 1 : 0.6}>
          <rect width={WIDTH} height={row.height} fill={YARN[row.kind].base} />
          {row.today || row.merged ? (
            <g transform={`scale(1 ${row.height / 6})`}>
              <rect
                width={WIDTH}
                height="6"
                fill={`url(#${id}-${row.kind}-${row.merged ? "diamonds" : "teeth"})`}
              />
            </g>
          ) : null}
        </g>
      ))}
    </svg>
  );
}

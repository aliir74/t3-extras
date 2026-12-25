import { weekStart, type ThreadKind } from "./evening.logic";

export interface Weft {
  readonly at: number;
  readonly kind: ThreadKind;
  readonly merged: boolean;
}
export type Cloth = Readonly<Record<string, Weft>>;

/**
 * Adds what the sidebar holds now to the cloth kept on this Mac, so a thread stays woven after the
 * list drops it. A reopened thread is unpicked, and last week's cloth is put away.
 */
export function weave(
  cloth: Cloth,
  threads: ReadonlyArray<{ readonly key: string; readonly weft: Weft | null }>,
  now: Date,
): Cloth {
  const start = weekStart(now);
  const next: Record<string, Weft> = {};
  let changed = false;
  for (const [key, weft] of Object.entries(cloth)) {
    if (weft.at >= start) next[key] = weft;
    else changed = true;
  }
  for (const { key, weft } of threads) {
    const held = next[key];
    if (weft === null || weft.at < start) {
      if (held) {
        delete next[key];
        changed = true;
      }
    } else if (
      !held ||
      held.at !== weft.at ||
      held.kind !== weft.kind ||
      held.merged !== weft.merged
    ) {
      next[key] = weft;
      changed = true;
    }
  }
  return changed ? next : cloth;
}

const patterns = [
  "Crown jewel",
  "Star chain",
  "Ram’s horns",
  "Cypress garden",
  "Jewel lattice",
  "Silk road",
  "Pomegranate orchard",
] as const;

export function layoutCloth(cloth: Cloth, now: Date) {
  const start = weekStart(now);
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const pattern = patterns[(now.getDay() + 6) % 7]!;
  const counts = { work: 0, personal: 0, own: 0 };
  let today = 0;
  let merged = 0;
  for (const thread of Object.values(cloth)) {
    if (thread.at < start) continue;
    counts[thread.kind]++;
    if (thread.at >= midnight) today++;
    if (thread.merged) merged++;
  }
  return { pattern, today, merged, ...counts };
}
export type KilimDesign = ReturnType<typeof layoutCloth>;

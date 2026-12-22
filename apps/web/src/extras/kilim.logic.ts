import { dayIndex, weekStart, type ThreadKind } from "./evening.logic";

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

export interface ClothRow extends Weft {
  readonly key: string;
  readonly y: number;
  readonly height: number;
  readonly today: boolean;
}

const TODAY_HEIGHT = 56;
const PAST_DAY_HEIGHT = 9;

/** Today weaves on top, newest highest; each earlier day of the week lies pressed flat below. */
export function layoutCloth(
  cloth: Cloth,
  now: Date,
): { readonly rows: ReadonlyArray<ClothRow>; readonly height: number } {
  const start = weekStart(now);
  const today = dayIndex(now.getTime(), start);
  const days = new Map<number, Array<[string, Weft]>>();
  for (const entry of Object.entries(cloth)) {
    if (entry[1].at < start) continue;
    const day = dayIndex(entry[1].at, start);
    days.set(day, [...(days.get(day) ?? []), entry]);
  }
  const rows: ClothRow[] = [];
  let y = 0;
  for (const day of [...days.keys()].sort((a, b) => b - a)) {
    const entries = days.get(day)!.sort((a, b) => b[1].at - a[1].at);
    const isToday = day === today;
    const height = isToday
      ? Math.min(6, TODAY_HEIGHT / entries.length)
      : Math.min(1.5, PAST_DAY_HEIGHT / entries.length);
    for (const [key, weft] of entries) {
      rows.push({ key, ...weft, y, height, today: isToday });
      y += height;
    }
    y += 1;
  }
  return { rows, height: Math.ceil(y) };
}

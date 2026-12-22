/** Attention long enough to call a thread the one you were in. */
export const ANCHOR_DWELL_MS = 2 * 60_000;
/** Longer than this somewhere else means you moved on, not that you drifted. */
export const MOVED_ON_MS = 10 * 60_000;
const EXPIRY_MS = 3 * 60 * 60_000;

export interface Tether {
  readonly current: string | null;
  /** When the current stretch of attention began; null while the window is not looked at. */
  readonly since: number | null;
  /** Attention on `current` in this visit, before `since`. */
  readonly dwell: number;
  readonly anchor: string | null;
  readonly leftAt: number;
  readonly hops: number;
}

export const IDLE_TETHER: Tether = {
  current: null,
  since: null,
  dwell: 0,
  anchor: null,
  leftAt: 0,
  hops: 0,
};

const dwellAt = (tether: Tether, now: number) =>
  tether.dwell + (tether.since === null ? 0 : now - tether.since);

export function look(tether: Tether, looking: boolean, now: number): Tether {
  if (looking === (tether.since !== null)) return tether;
  return { ...tether, dwell: dwellAt(tether, now), since: looking ? now : null };
}

export function visit(tether: Tether, key: string | null, now: number): Tether {
  // Settings, usage and new drafts are not a place you drift to.
  if (key === null || key === tether.current) return tether;
  const dwell = dwellAt(tether, now);
  const left = tether.current;
  const expired = tether.anchor !== null && now - tether.leftAt > EXPIRY_MS;
  let anchor = expired ? null : tether.anchor;
  let { leftAt, hops } = tether;
  if (
    left !== null &&
    left !== anchor &&
    dwell >= (anchor === null ? ANCHOR_DWELL_MS : MOVED_ON_MS)
  ) {
    anchor = left;
    hops = 0;
  }
  if (left !== null && left === anchor) leftAt = now;
  hops = key === anchor || anchor === null ? 0 : hops + 1;
  return {
    current: key,
    since: tether.since === null ? null : now,
    dwell: 0,
    anchor,
    leftAt,
    hops,
  };
}

export const cut = (tether: Tether): Tether => ({ ...tether, anchor: null, hops: 0 });

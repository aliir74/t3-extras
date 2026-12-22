import { useSyncExternalStore } from "react";

// One timer for every feature that follows the clock; it stops when nothing shows the time.
const listeners = new Set<() => void>();
let minute = 0;
let timer: ReturnType<typeof setInterval> | undefined;

const readMinute = () => Math.floor(Date.now() / 60_000);

function tick() {
  const next = readMinute();
  if (next === minute) return;
  minute = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) {
    minute = readMinute();
    timer = setInterval(tick, 15_000);
    // Timers stop while the Mac sleeps, so catch up as soon as the window is seen again.
    document.addEventListener("visibilitychange", tick);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", tick);
  };
}

function readSnapshot() {
  if (listeners.size === 0) minute = readMinute();
  return minute;
}

/** The time, to the minute. */
export function useMinute(): Date {
  return new Date(useSyncExternalStore(subscribe, readSnapshot) * 60_000);
}

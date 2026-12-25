import { useLayoutEffect } from "react";

import { eveningPhase } from "./evening.logic";
import { useMinute } from "./extrasClock";
import { useExtras } from "./extrasStore";

/** Warms the page and fades eligible work rows. */
export function EveningMode() {
  const now = useMinute();
  const fadeHour = useExtras((state) => state.fadeHour);
  const today = useExtras((state) => state.today);
  const { rest, warm } = eveningPhase(now, { fadeHour, today });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the evening styles live on <html>, outside React
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (warm > 0) root.setAttribute("data-x-warm", String(warm));
    root.toggleAttribute("data-x-rest", rest);
    return () => {
      root.removeAttribute("data-x-warm");
      root.removeAttribute("data-x-rest");
    };
  }, [rest, warm]);
  return null;
}

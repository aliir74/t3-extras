import { createContext, useState } from "react";
import { useExtraOn } from "./extrasStore";
import { withClosingStatus } from "./statusBars.logic";

export const PanelFooters = createContext<ReadonlyMap<string, string> | null>(null);

function createProjector() {
  let previous: Parameters<typeof withClosingStatus> | undefined;
  let result: ReturnType<typeof withClosingStatus>;
  return (...input: Parameters<typeof withClosingStatus>) => {
    if (previous?.[0] !== input[0] || previous[1] !== input[1]) {
      result = withClosingStatus(...input);
      previous = input;
    }
    return result;
  };
}

export function useClosingStatus(
  syncing: boolean | undefined,
  ...input: Parameters<typeof withClosingStatus>
) {
  const [project] = useState(createProjector);
  return useExtraOn("statusBars") && !(syncing && !input[1].length)
    ? project(...input)
    : { entries: input[0], footers: null };
}

import { useState } from "react";
import { useExtraOn } from "./extrasStore";
import { withClosingStatus } from "./statusBars.logic";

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

export function useClosingStatus(...input: Parameters<typeof withClosingStatus>) {
  const [project] = useState(createProjector);
  return useExtraOn("statusBars") ? project(...input) : input[0];
}

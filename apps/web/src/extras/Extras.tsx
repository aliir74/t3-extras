// oxlint-disable t3code/no-untranslated-copy -- the optional desktop extras use English labels
import { MoonIcon } from "lucide-react";
import { useEffect } from "react";

import "./extras.css";
import { EveningMode } from "./EveningMode";
import { startExtrasFlags, useExtraOn } from "./extrasStore";
import { Kilim } from "./Kilim";
import { startQuietMargins } from "./quietMargins";

/** Mounted once beside the app shell. */
export function Extras() {
  const evening = useExtraOn("evening");
  const quiet = useExtraOn("quiet");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mirrors the switches onto <html> and listens for other windows while the app shell is mounted
  useEffect(startExtrasFlags, []);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds document typing listeners while the feature is on
  useEffect(() => (quiet ? startQuietMargins() : undefined), [quiet]);
  return evening ? <EveningMode /> : null;
}

/** Sits above the sidebar's bottom buttons. */
export function ExtrasSidebarFoot() {
  const kilim = useExtraOn("kilim");
  const evening = useExtraOn("evening");
  return (
    <>
      {evening ? (
        <p data-x-rest-notice className="items-center gap-1.5 px-1 text-xs text-muted-foreground">
          <MoonIcon aria-hidden className="size-3" />
          Work threads dimmed
        </p>
      ) : null}
      {kilim ? <Kilim /> : null}
    </>
  );
}

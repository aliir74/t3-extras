// oxlint-disable t3code/no-untranslated-copy -- the optional desktop extras use English labels
import { WandIcon } from "lucide-react";

import { Popover, PopoverPopup, PopoverTrigger } from "../components/ui/popover";
import { SidebarMenuButton, SidebarMenuItem } from "../components/ui/sidebar";
import { Switch } from "../components/ui/switch";
import { cn } from "../lib/utils";
import { extrasDay } from "./evening.logic";
import { useMinute } from "./extrasClock";
import { EXTRAS, useExtras, type TodayMode } from "./extrasStore";

const TODAY_MODES: ReadonlyArray<{ readonly mode: TodayMode; readonly label: string }> = [
  { mode: "auto", label: "Normal" },
  { mode: "off", label: "Day off" },
  { mode: "late", label: "Working late" },
];
const FADE_HOURS = [15, 16, 17, 18, 19];

/** The one place that turns every extra on and off. */
export function ExtrasMenu() {
  const { on, setOn, setAll } = useExtras();
  const anyOn = EXTRAS.some((extra) => on[extra.id]);
  return (
    <SidebarMenuItem className="shrink-0">
      <Popover>
        <PopoverTrigger render={<SidebarMenuButton aria-label="Extras" size="icon" />}>
          <WandIcon />
        </PopoverTrigger>
        <PopoverPopup side="top" align="start" width="md" data-x-extras-menu>
          <div className="flex items-center justify-between gap-3 pb-1">
            <p className="text-sm font-medium">Extras</p>
            <Switch
              size="sm"
              checked={anyOn}
              onCheckedChange={(value) => setAll(value)}
              aria-label="All extras"
            />
          </div>
          <ul>
            {EXTRAS.map((extra) => (
              <li key={extra.id} className="py-1.5">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block text-sm">{extra.label}</span>
                    <span className="block text-xs text-muted-foreground">{extra.hint}</span>
                  </span>
                  <Switch
                    size="sm"
                    checked={on[extra.id]}
                    onCheckedChange={(value) => setOn(extra.id, value)}
                    aria-label={extra.label}
                  />
                </label>
                {extra.id === "evening" && on.evening ? <EveningOptions /> : null}
              </li>
            ))}
          </ul>
        </PopoverPopup>
      </Popover>
    </SidebarMenuItem>
  );
}

function EveningOptions() {
  const { fadeHour, setFadeHour, today, setToday } = useExtras();
  const day = extrasDay(useMinute());
  const mode = today.day === day ? today.mode : "auto";
  return (
    <div className="mt-1.5 flex flex-col gap-1.5 text-xs">
      <div role="group" aria-label="Today" className="flex gap-1">
        {TODAY_MODES.map((option) => (
          <Choice
            key={option.mode}
            chosen={mode === option.mode}
            onClick={() => setToday(day, option.mode)}
          >
            {option.label}
          </Choice>
        ))}
      </div>
      <div role="group" aria-label="Work fades at" className="flex items-center gap-1">
        <span className="me-1 text-muted-foreground">Work fades at</span>
        {FADE_HOURS.map((hour) => (
          <Choice key={hour} chosen={fadeHour === hour} onClick={() => setFadeHour(hour)}>
            {String(hour - 12)}
          </Choice>
        ))}
        <span className="text-muted-foreground">pm</span>
      </div>
    </div>
  );
}

function Choice(props: {
  readonly chosen: boolean;
  readonly onClick: () => void;
  readonly children: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={props.chosen}
      onClick={props.onClick}
      className={cn(
        "cursor-pointer whitespace-nowrap rounded-md border px-1.5 py-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
        props.chosen
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border text-muted-foreground hover:text-foreground",
      )}
    >
      {props.children}
    </button>
  );
}

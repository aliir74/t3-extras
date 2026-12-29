// oxlint-disable t3code/no-untranslated-copy -- the optional desktop extras use English labels
import {
  ChevronDownIcon,
  ImagesIcon,
  MessagesSquareIcon,
  MoonIcon,
  PanelsTopLeftIcon,
  WandIcon,
} from "lucide-react";
import { useId, useState } from "react";

import { Button } from "../components/ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../components/ui/popover";
import { Select, SelectItem, SelectPopup, SelectTrigger } from "../components/ui/select";
import { SidebarMenuButton, SidebarMenuItem } from "../components/ui/sidebar";
import { Switch } from "../components/ui/switch";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../components/ui/tooltip";
import { cn } from "../lib/utils";
import { extrasDay } from "./evening.logic";
import { useMinute } from "./extrasClock";
import { EXTRA_GROUPS, EXTRAS, useExtras, type Extra, type TodayMode } from "./extrasStore";

const TODAY_MODES: ReadonlyArray<{ readonly mode: TodayMode; readonly label: string }> = [
  { mode: "auto", label: "Normal" },
  { mode: "off", label: "Day off" },
  { mode: "late", label: "Working late" },
];
const FADE_HOURS = [15, 16, 17, 18, 19];
const icons = {
  focus: MoonIcon,
  layout: PanelsTopLeftIcon,
  threads: MessagesSquareIcon,
  images: ImagesIcon,
};

export function ExtrasMenu() {
  return (
    <SidebarMenuItem className="min-w-0 *:max-w-full">
      <Popover>
        <PopoverTrigger render={<SidebarMenuButton aria-label="Extras" size="icon" />}>
          <WandIcon />
        </PopoverTrigger>
        <PopoverPopup
          side="top"
          align="start"
          padding="none"
          data-x-extras-menu
          aria-label="Extras"
        >
          <ExtrasPanel />
        </PopoverPopup>
      </Popover>
    </SidebarMenuItem>
  );
}

function ExtrasPanel() {
  const { enabled, setEnabled, on } = useExtras();
  const [open, setOpen] = useState<keyof typeof icons | null>("focus");
  const id = useId();
  const count = EXTRAS.filter((extra) => on[extra.id]).length;
  return (
    <div className="w-90 max-w-[calc(100vw-2rem)] bg-popover">
      <div className="flex items-center gap-3 px-4 py-3.5">
        <span className="text-base font-semibold">Extras</span>
        <span className="ms-auto text-xs text-muted-foreground" aria-live="polite">
          {enabled ? `${count} of ${EXTRAS.length} on` : "Paused"}
        </span>
        <Switch
          size="sm"
          checked={enabled}
          onCheckedChange={setEnabled}
          aria-label="Enable extras"
        />
      </div>
      <div inert={!enabled} className="inert:opacity-50">
        {EXTRA_GROUPS.map((group) => {
          const Icon = icons[group.id];
          const expanded = open === group.id;
          const panelId = `${id}-${group.id}`;
          return (
            <section key={group.id} className="border-t">
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={panelId}
                aria-label={group.title}
                onClick={() => setOpen(expanded ? null : group.id)}
                className="flex w-full cursor-pointer items-center gap-2.5 px-4 py-3.5 text-start hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none aria-expanded:pb-2"
              >
                <Icon
                  aria-hidden
                  className={cn("size-4 shrink-0 self-start mt-0.5", expanded && "text-primary")}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{group.title}</span>
                  {!expanded && (
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {group.summary}
                    </span>
                  )}
                </span>
                <span className="text-xs text-muted-foreground">{group.items.length}</span>
                <ChevronDownIcon
                  aria-hidden
                  className={cn("size-4 shrink-0", expanded && "rotate-180 text-primary")}
                />
              </button>
              <ul id={panelId} hidden={!expanded} className="px-3 pb-2.5 sm:ps-9">
                {expanded && group.items.map((extra) => <ExtraRow key={extra.id} extra={extra} />)}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function ExtraRow({ extra }: { extra: Extra }) {
  const { on, setOn } = useExtras();
  return (
    <li>
      <Tooltip>
        <TooltipTrigger
          render={
            <label className="flex min-h-9 cursor-pointer items-center justify-between gap-2 rounded-md px-1.5 py-1.5 text-sm hover:bg-accent/60" />
          }
          delay={500}
        >
          <span>
            {extra.label}
            {"name" in extra && (
              <span className="ms-0.5 text-xs text-muted-foreground"> {extra.name}</span>
            )}
          </span>
          <Switch
            size="sm"
            checked={on[extra.id]}
            onCheckedChange={(value) => setOn(extra.id, value)}
            aria-description={extra.hint}
          />
        </TooltipTrigger>
        <TooltipPopup side="right">{extra.hint}</TooltipPopup>
      </Tooltip>
      {extra.id === "evening" && on.evening ? <EveningOptions /> : null}
    </li>
  );
}

function EveningOptions() {
  const { fadeHour, setFadeHour, today, setToday } = useExtras();
  const day = extrasDay(useMinute());
  const mode = today.day === day ? today.mode : "auto";
  return (
    <div className="mx-1.5 mb-1.5 space-y-2 rounded-lg bg-muted/60 p-2 text-xs">
      <div role="group" aria-label="Today" className="flex flex-wrap justify-between gap-0.5">
        {TODAY_MODES.map((option) => (
          <Button
            key={option.mode}
            size="compact"
            variant={mode === option.mode ? "default" : "ghost"}
            aria-pressed={mode === option.mode}
            onClick={() => setToday(day, option.mode)}
          >
            {option.label}
          </Button>
        ))}
      </div>
      <div className="flex items-center justify-between ps-2">
        Work fades at
        <Select
          value={fadeHour}
          onValueChange={(hour) => {
            if (hour !== null) setFadeHour(hour);
          }}
        >
          <SelectTrigger aria-label="Work fades at" size="compact" variant="ghost">
            {fadeHour - 12} pm
          </SelectTrigger>
          <SelectPopup>
            {FADE_HOURS.map((hour) => (
              <SelectItem key={hour} value={hour}>
                {hour - 12} pm
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      </div>
    </div>
  );
}

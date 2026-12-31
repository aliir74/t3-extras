// oxlint-disable t3code/no-untranslated-copy -- the optional desktop extras use English labels
import { create } from "zustand";
import { persist } from "zustand/middleware";

export const EXTRA_GROUPS = [
  {
    id: "focus",
    title: "Focus",
    summary: "Evening mode, side panels, status bars, questions",
    items: [
      {
        id: "evening",
        label: "Evening mode",
        hint: "Dim work threads after hours and warm the page at 9 pm.",
      },
      {
        id: "quiet",
        label: "Dim panels while typing",
        hint: "Quiet margins dims both side panels while you write.",
      },
      {
        id: "statusBars",
        label: "Keep status bars last",
        hint: "Hold status bars until the run completes, across all agents.",
      },
      {
        id: "onecall",
        label: "Focus on one question",
        hint: "One call at a time keeps the next question sharp.",
      },
    ],
  },
  {
    id: "layout",
    title: "Composer & layout",
    summary: "Composer, reasoning, sidebar, tray",
    items: [
      {
        id: "compact",
        label: "Compact composer",
        hint: "Keep attachments beside the prompt and controls in a slim footer.",
      },
      {
        id: "reasoning",
        label: "Separate effort & speed",
        hint: "Show reasoning controls beside the model picker.",
      },
      {
        id: "inbox",
        label: "Compact sidebar",
        hint: "Show the thread title and project icon above the project name.",
      },
      {
        id: "groupTint",
        label: "Group color background",
        hint: "Tint each group and its threads with the group icon’s color.",
      },
      {
        id: "workspace",
        label: "Workspace tray",
        hint: "Show usage limits and context with workspace actions.",
      },
    ],
  },
  {
    id: "threads",
    title: "Threads",
    summary: "Inline replies, Tether, Story spine, Kilim",
    items: [
      {
        id: "inlineReplies",
        label: "Inline replies",
        hint: "Send a choice from an HTML card directly to this thread.",
      },
      {
        id: "tether",
        label: "Return to a thread",
        name: "Tether",
        hint: "Show a link back to the thread you left.",
      },
      {
        id: "spine",
        label: "Jump to key moments",
        name: "Story spine",
        hint: "Jump to turning points in a long thread.",
      },
      {
        id: "kilim",
        label: "Weave finished threads",
        name: "Kilim",
        hint: "Weave a weekly pattern in the sidebar.",
      },
    ],
  },
  {
    id: "images",
    title: "Images",
    summary: "Fold generated images, slide to compare",
    items: [
      {
        id: "generatedImages",
        label: "Fold generated images",
        hint: "Group images Codex adds after the closing boxes.",
      },
      { id: "compare", label: "Slide to compare", hint: "Drag between before and after images." },
    ],
  },
] as const;

export type Extra = (typeof EXTRA_GROUPS)[number]["items"][number];
export const EXTRAS = EXTRA_GROUPS.flatMap<Extra>((group) => group.items);
export type ExtraId = Extra["id"];
/** `off` rests work threads all day; `late` holds evening mode back until the next morning. */
export type TodayMode = "auto" | "off" | "late";

interface ExtrasState {
  readonly enabled: boolean;
  readonly on: Readonly<Record<ExtraId, boolean>>;
  readonly fadeHour: number;
  readonly today: { readonly day: string; readonly mode: TodayMode };
  readonly setOn: (id: ExtraId, value: boolean) => void;
  readonly setEnabled: (value: boolean) => void;
  readonly setFadeHour: (hour: number) => void;
  readonly setToday: (day: string, mode: TodayMode) => void;
}

const defaults = Object.fromEntries(EXTRAS.map((extra) => [extra.id, true])) as Record<
  ExtraId,
  boolean
>;

const STORAGE_KEY = "t3-extras:v1";

export const useExtras = create<ExtrasState>()(
  persist(
    (set) => ({
      enabled: true,
      on: defaults,
      fadeHour: 16,
      today: { day: "", mode: "auto" },
      setOn: (id, value) => set((state) => ({ on: { ...state.on, [id]: value } })),
      setEnabled: (enabled) => set({ enabled }),
      setFadeHour: (fadeHour) => set({ fadeHour }),
      setToday: (day, mode) => set({ today: { day, mode } }),
    }),
    {
      name: STORAGE_KEY,
      // A feature added later is on for people who already have saved switches.
      merge: (saved, current) => {
        const previous = (saved ?? {}) as Partial<ExtrasState>;
        return { ...current, ...previous, on: { ...current.on, ...previous.on } };
      },
    },
  ),
);

const isExtraOn = (state: ExtrasState, id: ExtraId) => state.enabled && state.on[id];

export const useExtraOn = (id: ExtraId) => useExtras((state) => isExtraOn(state, id));

/** Mirrors the switches onto <html>, where extras.css reads them, and follows other windows. */
export function startExtrasFlags(): () => void {
  const root = document.documentElement;
  const apply = () => {
    const state = useExtras.getState();
    for (const { id } of EXTRAS) {
      root.toggleAttribute(`data-x-${id}`, isExtraOn(state, id));
    }
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) void useExtras.persist.rehydrate();
  };
  apply();
  const unsubscribe = useExtras.subscribe(apply);
  window.addEventListener("storage", onStorage);
  return () => {
    unsubscribe();
    window.removeEventListener("storage", onStorage);
    for (const { id } of EXTRAS) root.removeAttribute(`data-x-${id}`);
  };
}

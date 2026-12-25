// oxlint-disable t3code/no-untranslated-copy -- the optional desktop extras use English labels
import { create } from "zustand";
import { persist } from "zustand/middleware";

/** One entry per feature. The switch list, the defaults and the `data-x-*` flags all read this. */
export const EXTRAS = [
  {
    id: "reasoning",
    label: "Separate reasoning",
    hint: "Change effort and speed beside the model picker.",
  },
  {
    id: "compact",
    label: "Compact composer",
    hint: "Keep attachments beside the prompt and controls in a slim footer.",
  },
  {
    id: "inbox",
    label: "Compact sidebar",
    hint: "Title and project icon first, project name below.",
  },
  {
    id: "workspace",
    label: "Workspace tray",
    hint: "Show limits and context alongside the existing workspace actions.",
  },
  {
    id: "evening",
    label: "Evening mode",
    hint: "Work threads fade after work, warm paper at 9 pm",
  },
  { id: "kilim", label: "Kilim", hint: "Finished threads weave a cloth in the sidebar" },
  { id: "tether", label: "Tether", hint: "A way back to the thread you drifted from" },
  { id: "spine", label: "Story spine", hint: "The turning points of a long thread" },
  { id: "quiet", label: "Quiet margins", hint: "Both sides fade while you write" },
  { id: "onecall", label: "One call at a time", hint: "Only the next question stays sharp" },
  {
    id: "generatedImages",
    label: "Fold generated images",
    hint: "Group images Codex adds after the closing boxes.",
  },
  { id: "compare", label: "Slide to compare", hint: "Drag between before and after images" },
] as const;

export type ExtraId = (typeof EXTRAS)[number]["id"];
/** `off` rests work threads all day; `late` holds evening mode back until the next morning. */
export type TodayMode = "auto" | "off" | "late";

interface ExtrasState {
  readonly on: Readonly<Record<ExtraId, boolean>>;
  readonly fadeHour: number;
  readonly today: { readonly day: string; readonly mode: TodayMode };
  readonly setOn: (id: ExtraId, value: boolean) => void;
  readonly setAll: (value: boolean) => void;
  readonly setFadeHour: (hour: number) => void;
  readonly setToday: (day: string, mode: TodayMode) => void;
}

const all = (value: boolean) =>
  Object.fromEntries(EXTRAS.map((extra) => [extra.id, value])) as Record<ExtraId, boolean>;

const STORAGE_KEY = "t3-extras:v1";

export const useExtras = create<ExtrasState>()(
  persist(
    (set) => ({
      on: all(true),
      fadeHour: 16,
      today: { day: "", mode: "auto" },
      setOn: (id, value) => set((state) => ({ on: { ...state.on, [id]: value } })),
      setAll: (value) => set({ on: all(value) }),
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

export const useExtraOn = (id: ExtraId) => useExtras((state) => state.on[id]);

/** Mirrors the switches onto <html>, where extras.css reads them, and follows other windows. */
export function startExtrasFlags(): () => void {
  const root = document.documentElement;
  const apply = () => {
    for (const { id } of EXTRAS) {
      root.toggleAttribute(`data-x-${id}`, useExtras.getState().on[id]);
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

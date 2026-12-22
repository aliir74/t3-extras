# Extras

The desktop switches live in this folder.

| Switch             | Main files                                     |
| ------------------ | ---------------------------------------------- |
| Evening mode       | `EveningMode.tsx`, `evening.logic.ts`          |
| Kilim              | `Kilim.tsx`, `kilim.logic.ts`, `kilimStore.ts` |
| Tether             | `Tether.tsx`, `tether.logic.ts`                |
| Story spine        | `StorySpine.tsx`, `spine.logic.ts`             |
| Quiet margins      | `quietMargins.ts`, `extras.css`                |
| One call at a time | `extras.css`                                   |
| Slide to compare   | `SlideToCompare.tsx`, `compare.logic.ts`       |

## Add one

1. Add an entry to `EXTRAS` in `extrasStore.ts`. The switch, the default (on) and the `data-x-<id>` flag on `<html>` come from it.
2. Styles go in `extras.css` under `[data-x-<id>]`. A component returns `null` when `useExtraOn("<id>")` is false.
3. A component that fills the whole app goes in `Extras.tsx`; one at the bottom of the sidebar goes in `ExtrasSidebarFoot`.
4. Off must remove it fully.

## Local builds

Follow the [development guide](../../../../docs/operations/00_development.md). The install script swaps an existing web build in `apps/web/dist`. It only affects desktop apps already configured to load that directory.

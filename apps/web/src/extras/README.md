# Desktop extras

See the [setup and usage guide](../../../../README.md) for installation and examples. The wand opens `ExtrasMenu.tsx`. The switch list, saved preferences and root HTML attributes come from `extrasStore.ts`.

| Switch                            | Source                                                                |
| --------------------------------- | --------------------------------------------------------------------- |
| Weave finished threads (Kilim)    | `Kilim.tsx`, `kilim.logic.ts`, `kilimStore.ts`, `paintKilim.ts`       |
| Separate effort & speed           | `../components/chat/ComposerControlsBar.tsx`                          |
| Compact composer                  | `../components/chat/ChatComposer.tsx`, `extras.css`                   |
| Compact sidebar                   | `../components/Sidebar.tsx`, `extras.css`                             |
| Group color background            | `../components/Sidebar.tsx`, `extrasStore.ts`                         |
| Workspace tray                    | `../components/chat/ThreadDetailsPanel.tsx`, `extras.css`             |
| Evening mode                      | `EveningMode.tsx`, `evening.logic.ts`, `useThreadKinds.ts`            |
| Inline replies                    | `InlineReply.tsx`, `inlineReply.logic.ts`                             |
| Return to a thread (Tether)       | `Tether.tsx`, `tether.logic.ts`                                       |
| Jump to key moments (Story spine) | `StorySpine.tsx`, `spine.logic.ts`                                    |
| Dim panels while typing           | `quietMargins.ts`, `extras.css`                                       |
| Keep status bars last             | `statusBars.logic.ts`, `useClosingStatus.ts`, `AssistantMarkdown.tsx` |
| Focus on one question             | `extras.css`                                                          |
| Fold generated images             | `AssistantMarkdown.tsx`, `generatedImages.logic.ts`                   |
| Slide to compare                  | `SlideToCompare.tsx`, `compare.logic.ts`                              |

## Add a switch

1. Add an item to the matching section of `EXTRA_GROUPS` in `extrasStore.ts`. New switches default to on.
2. Scope styles under `[data-x-<id>]` in `extras.css`. Read component state with `useExtraOn("<id>")` so the master pause applies.
3. Mount app-wide components in `Extras.tsx` and sidebar footer components in `ExtrasSidebarFoot`.
4. Check that switching the feature off restores the original behavior. Document the switch here and in the root README.

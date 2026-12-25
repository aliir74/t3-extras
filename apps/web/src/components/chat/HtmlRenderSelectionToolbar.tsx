import {
  ASSISTANT_CITATION_MAX_TEXT_LENGTH,
  AssistantCitation,
} from "@t3tools/contracts/assistantCitations";
import { type MessageId } from "@t3tools/contracts/baseSchemas";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import { withAssistantCitationHtmlRender } from "@t3tools/shared/assistantCitations";
import type { HtmlRenderSelection } from "@t3tools/shared/htmlRender";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { useEffect, useEffectEvent, useId, useRef, useState, type RefObject } from "react";

import type { AssistantCitationSourceAnchor } from "~/lib/assistantTextSelection";
import {
  htmlRenderSelectionPlacement,
  releaseHtmlRenderSelectionOwner,
  setHtmlRenderSelectionOwner,
  useHtmlRenderSelectionOwner,
  type HtmlRenderBridge,
} from "~/lib/htmlRenderSelection";

import {
  SelectionToolbarActions,
  type SelectionToolbarPlacement,
} from "./AssistantSelectionToolbar";

const decodeCitation = Schema.decodeUnknownOption(AssistantCitation);

export interface HtmlRenderCitationSource {
  readonly threadRef: ScopedThreadRef;
  readonly messageId: MessageId;
  readonly title: string;
}

export interface HtmlRenderCiteActions {
  readonly citationSource: HtmlRenderCitationSource;
  readonly onCite: (
    citation: AssistantCitation,
    sourceAnchor: AssistantCitationSourceAnchor,
  ) => boolean;
  readonly onAskInSideChat?: ((citation: AssistantCitation) => boolean) | undefined;
}

/**
 * Selection actions for a page in an HTML render frame. The page reports its selection through
 * the bridge; its rects are clamped to the frame, so a page can at most show these actions
 * inside its own frame, for its own text, and only a host click cites.
 */
export function useHtmlRenderSelectionToolbar({
  frameRef,
  bridgeRef,
  zoom,
  getBounds,
  container,
  actions,
  sourceAnchor,
  onAfterCite,
}: {
  frameRef: RefObject<HTMLIFrameElement | null>;
  bridgeRef: RefObject<HtmlRenderBridge | null>;
  zoom: number;
  /** The scroller that clips the frame; the actions stay inside it. */
  getBounds: () => HTMLElement | null;
  container?: HTMLElement | null | undefined;
  actions: HtmlRenderCiteActions | undefined;
  /** The anchor the comment editor opens beside, given the quote's rect in the page. */
  sourceAnchor: (selection: HtmlRenderSelection) => AssistantCitationSourceAnchor | null;
  onAfterCite?: (() => void) | undefined;
}) {
  const owner = useId();
  const active = useHtmlRenderSelectionOwner() === owner;
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{
    selection: HtmlRenderSelection;
    placement: SelectionToolbarPlacement | null;
  } | null>(null);

  const measure = (selection: HtmlRenderSelection): SelectionToolbarPlacement | null => {
    const frame = frameRef.current;
    const bounds = getBounds();
    if (!frame || !bounds) return null;
    return htmlRenderSelectionPlacement(
      selection,
      frame.getBoundingClientRect(),
      zoom,
      bounds.getBoundingClientRect(),
    );
  };
  const dismiss = () => {
    setState(null);
    releaseHtmlRenderSelectionOwner(owner);
  };
  const onSelection = (selection: HtmlRenderSelection | null) => {
    if (selection === null) {
      dismiss();
      return;
    }
    setHtmlRenderSelectionOwner(owner);
    setState({ selection, placement: measure(selection) });
  };

  const shown = active && state !== null;
  const followHost = useEffectEvent(() =>
    setState((current) => current && { ...current, placement: measure(current.selection) }),
  );
  // A host press does not collapse the page's selection, so only the actions go. Zoom buttons
  // are host presses too, so a zoomed page never shows stale actions.
  const dismissOutside = useEffectEvent((target: EventTarget | null) => {
    if (
      !(target instanceof Node) ||
      (target !== frameRef.current && !toolbarRef.current?.contains(target))
    ) {
      dismiss();
    }
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows host scroll and resize to keep the actions beside a selection in a frame, and dismisses them on a press or focus elsewhere
  useEffect(() => {
    if (!shown) return;
    const update = () => followHost();
    const onOutside = (event: Event) => dismissOutside(event.target);
    window.addEventListener("scroll", update, { capture: true, passive: true });
    window.addEventListener("resize", update);
    document.addEventListener("pointerdown", onOutside, true);
    document.addEventListener("focusin", onOutside);
    return () => {
      window.removeEventListener("scroll", update, { capture: true });
      window.removeEventListener("resize", update);
      document.removeEventListener("pointerdown", onOutside, true);
      document.removeEventListener("focusin", onOutside);
    };
  }, [shown]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the shared toolbar slot back when this frame unmounts
  useEffect(() => () => releaseHtmlRenderSelectionOwner(owner), [owner]);

  if (!actions) return { onSelection: undefined, toolbar: null };
  const selection = state?.selection;
  const tooLong =
    selection !== undefined && selection.text.length > ASSISTANT_CITATION_MAX_TEXT_LENGTH;
  const { citationSource } = actions;
  const citation =
    selection === undefined || tooLong
      ? null
      : Option.getOrNull(
          decodeCitation({
            version: 1,
            ...citationSource.threadRef,
            messageId: citationSource.messageId,
            text: selection.text,
            start: selection.start,
            end: selection.end,
            prefix: selection.prefix,
            suffix: selection.suffix,
          }).pipe(
            Option.map((quote) => withAssistantCitationHtmlRender(quote, citationSource.title)),
          ),
        );
  const finish = () => {
    bridgeRef.current?.clearSelection();
    dismiss();
    onAfterCite?.();
  };
  const cite = () => {
    if (citation === null || selection === undefined) return;
    const anchor = sourceAnchor(selection);
    if (anchor === null || !actions.onCite(citation, anchor)) return;
    finish();
  };
  const askInSideChat = () => {
    if (citation === null || !actions.onAskInSideChat?.(citation)) return;
    finish();
  };
  const toolbar =
    shown && state.placement !== null && (citation !== null || tooLong) ? (
      <SelectionToolbarActions
        toolbarRef={toolbarRef}
        placement={state.placement}
        tooLong={tooLong}
        onCite={cite}
        onAskInSideChat={actions.onAskInSideChat ? askInSideChat : undefined}
        onDismiss={() => {
          bridgeRef.current?.clearSelection();
          dismiss();
        }}
        container={container}
      />
    ) : null;
  return { onSelection, toolbar };
}

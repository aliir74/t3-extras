import type { HtmlRenderRect, HtmlRenderSelection } from "@t3tools/shared/htmlRender";
import type { AssistantTextSelector } from "@t3tools/shared/assistantCitations";

import { useSyncExternalStore } from "react";

import { isSelectionRectVisible } from "./selectionActions";

type Rect = HtmlRenderRect;

/** The host side of a page's selection bridge (HTML_RENDER_SELECTION_SCRIPT). */
export interface HtmlRenderBridge {
  clearSelection(): void;
  /**
   * Paints the quote in the page; `rect` is in the page's viewport pixels. `unavailable` means no
   * bridge answered (the page loaded without one, or never loaded), so nothing says the text changed.
   */
  highlight(
    selector: AssistantTextSelector,
  ): Promise<{ found: boolean; rect?: Rect; unavailable?: true }>;
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/**
 * Maps a rect the page reported into host viewport pixels. A page can report any rect, so the
 * result is clamped to its frame: a page never places host UI outside its own frame.
 */
export function frameRectToHost(rect: Rect, frame: Rect, zoom: number): Rect {
  return {
    left: clamp(frame.left + rect.left * zoom, frame.left, frame.right),
    top: clamp(frame.top + rect.top * zoom, frame.top, frame.bottom),
    right: clamp(frame.left + rect.right * zoom, frame.left, frame.right),
    bottom: clamp(frame.top + rect.bottom * zoom, frame.top, frame.bottom),
  };
}

/** Where the selection toolbar goes, or null while the selection is scrolled out of view. */
export function htmlRenderSelectionPlacement(
  selection: Pick<HtmlRenderSelection, "rects" | "anchorLeft">,
  frame: Rect,
  zoom: number,
  bounds: Rect,
): { bounds: Rect; selection: { top: number; bottom: number }; anchorLeft: number } | null {
  const rects = selection.rects.map((rect) => frameRectToHost(rect, frame, zoom));
  const union = {
    left: Math.min(...rects.map((rect) => rect.left)),
    top: Math.min(...rects.map((rect) => rect.top)),
    right: Math.max(...rects.map((rect) => rect.right)),
    bottom: Math.max(...rects.map((rect) => rect.bottom)),
  };
  if (rects.length === 0 || !isSelectionRectVisible(union, [frame, bounds])) return null;
  return {
    bounds,
    selection: { top: union.top, bottom: union.bottom },
    anchorLeft: clamp(frame.left + selection.anchorLeft * zoom, frame.left, frame.right),
  };
}

/**
 * Which HTML render's selection shows its actions. A page selection lives in its own frame, so
 * a selection in one frame, or in the chat, leaves the others in place; this keeps one set of
 * actions on screen.
 */
let activeOwner: string | null = null;
const ownerListeners = new Set<() => void>();

export function setHtmlRenderSelectionOwner(owner: string | null) {
  if (activeOwner === owner) return;
  activeOwner = owner;
  for (const listener of ownerListeners) listener();
}

export function releaseHtmlRenderSelectionOwner(owner: string) {
  if (activeOwner === owner) setHtmlRenderSelectionOwner(null);
}

const onHostSelectionChange = () => {
  const selection = document.getSelection();
  if (selection !== null && !selection.isCollapsed) setHtmlRenderSelectionOwner(null);
};

function subscribeOwner(listener: () => void) {
  if (ownerListeners.size === 0) {
    document.addEventListener("selectionchange", onHostSelectionChange);
  }
  ownerListeners.add(listener);
  return () => {
    ownerListeners.delete(listener);
    if (ownerListeners.size === 0) {
      document.removeEventListener("selectionchange", onHostSelectionChange);
    }
  };
}

const readOwner = () => activeOwner;

export function useHtmlRenderSelectionOwner() {
  return useSyncExternalStore(subscribeOwner, readOwner, readOwner);
}

/** True while an HTML render shows selection actions, which the chat's own toolbar yields to. */
export function useHtmlRenderSelectionActive() {
  return useHtmlRenderSelectionOwner() !== null;
}

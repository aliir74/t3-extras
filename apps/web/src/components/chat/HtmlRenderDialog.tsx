import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import {
  HTML_RENDER_COLUMN_WIDTH,
  htmlRenderFitHeight,
  type HtmlRenderReference,
} from "@t3tools/shared/htmlRender";
import { useGT } from "gt-react";
import { MinusIcon, PlusIcon, XIcon } from "lucide-react";
import { useRef, useState } from "react";

import type { AssistantCitationSourceAnchor } from "~/lib/assistantTextSelection";
import type { HtmlRenderBridge } from "~/lib/htmlRenderSelection";
import { observeResize } from "~/lib/observeResize";
import { textDirection } from "~/textDirection";

import { HtmlRenderDocument, type HtmlRenderDocumentBridge } from "../files/BrowserDocumentFrame";
import { Button } from "../ui/button";
import { Dialog, DialogPopup, DialogTitle } from "../ui/dialog";
import {
  type HtmlRenderCiteActions,
  useHtmlRenderSelectionToolbar,
} from "./HtmlRenderSelectionToolbar";

export function HtmlRenderDialog(props: {
  readonly src: string;
  /** Loads the page from its plain asset URL with the selection bridge; `src` is the fallback. */
  readonly bridge?: Omit<HtmlRenderDocumentBridge, "fullscreen"> | undefined;
  readonly htmlRender: HtmlRenderReference;
  readonly threadRef?: ScopedThreadRef | undefined;
  readonly onComplete?: () => void;
  readonly onClose: () => void;
  /**
   * The composer sits behind this dialog, so a cite closes it and anchors the comment editor
   * on the inline frame (`inlineSourceAnchor`), which paints the quote there.
   */
  readonly cite?:
    | (HtmlRenderCiteActions & {
        readonly inlineSourceAnchor: () => AssistantCitationSourceAnchor | null;
      })
    | undefined;
}) {
  const gt = useGT();
  const { title } = props.htmlRender;
  const [zoom, setZoom] = useState(1);
  const previewRef = useRef<HTMLIFrameElement>(null);
  const bridgeRef = useRef<HtmlRenderBridge | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  // State, not a ref: the actions portal into it, and the popup mounts after the first commit.
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(HTML_RENDER_COLUMN_WIDTH);
  // A callback ref, since the popup can mount after this component's first commit.
  const measureBox = (box: HTMLDivElement) => {
    setWidth(box.clientWidth);
    return observeResize(box, ([entry]) => {
      // Rounded like clientWidth, so the two writes agree at fractional widths.
      if (entry) setWidth(Math.round(entry.contentRect.width));
    });
  };
  const [contentHeight, setContentHeight] = useState<number>();
  // Zoom divides the page's layout width, so the page reflows to fill the card
  // at every level, and the frame is as tall as the page so only the card scrolls.
  const height = htmlRenderFitHeight(props.htmlRender, width / zoom, contentHeight);
  const { cite } = props;
  // Presses on the actions must land inside the popup, or the modal reads them as outside presses.
  const selectionToolbar = useHtmlRenderSelectionToolbar({
    frameRef: previewRef,
    bridgeRef,
    zoom,
    getBounds: () => cardRef.current,
    container,
    actions: cite,
    sourceAnchor: () => cite?.inlineSourceAnchor() ?? null,
    onAfterCite: props.onClose,
  });
  return (
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <DialogPopup
        variant="media"
        showCloseButton={false}
        bottomStickOnMobile={false}
        className="row-start-1"
        initialFocus={previewRef}
      >
        <DialogTitle className="sr-only">{gt`Expanded ${{ title }} preview`}</DialogTitle>
        {/* 1144px is the widest the server measures a page; pages are written for the reply column and stretch badly beyond it. */}
        <div ref={setContainer} className="relative w-[min(92vw,1176px)]">
          <Button
            aria-label={gt`Close`}
            size="icon-xs"
            variant="media-close"
            className="absolute right-0 -top-10 z-20"
            onClick={props.onClose}
          >
            <XIcon />
          </Button>
          {/* Keep the measured width fixed when a page reflows just enough to toggle the scrollbar. */}
          <div
            ref={cardRef}
            className="max-h-[min(86vh,calc(100vh-160px))] scrollbar-gutter-stable overflow-y-auto overscroll-contain rounded-lg bg-background p-4 shadow-2xl ring-1 ring-border/70"
          >
            <div ref={measureBox}>
              <div style={{ zoom, height }}>
                <HtmlRenderDocument
                  key={props.src}
                  frameRef={previewRef}
                  src={props.src}
                  bridge={
                    props.bridge === undefined ? undefined : { ...props.bridge, fullscreen: true }
                  }
                  title={title}
                  threadRef={props.threadRef}
                  className="block size-full outline-none"
                  awaitingHeight={contentHeight === undefined}
                  onContentHeight={(height) => setContentHeight(height)}
                  {...(props.onComplete ? { onComplete: props.onComplete } : {})}
                  onUnhandledEscape={props.onClose}
                  bridgeRef={bridgeRef}
                  onSelection={selectionToolbar.onSelection}
                />
              </div>
            </div>
          </div>
          {selectionToolbar.toolbar}
          <div className="mt-2 flex min-w-0 items-center justify-center gap-3 text-xs text-white/80">
            <span className="truncate" dir={textDirection(title)}>
              {title}
            </span>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                aria-label={gt`Zoom out`}
                size="icon-sm"
                variant="overlay"
                disabled={zoom === 0.5}
                onClick={() => setZoom((value) => value - 0.25)}
              >
                <MinusIcon />
              </Button>
              <Button
                aria-label={gt`Reset zoom`}
                size="sm"
                variant="overlay"
                onClick={() => setZoom(1)}
              >
                {Math.round(zoom * 100)}%
              </Button>
              <Button
                aria-label={gt`Zoom in`}
                size="icon-sm"
                variant="overlay"
                disabled={zoom === 2}
                onClick={() => setZoom((value) => value + 0.25)}
              >
                <PlusIcon />
              </Button>
            </div>
          </div>
        </div>
      </DialogPopup>
    </Dialog>
  );
}

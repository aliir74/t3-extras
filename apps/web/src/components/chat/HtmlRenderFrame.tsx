import type { AssetResource } from "@t3tools/contracts/assets";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import {
  HTML_RENDER_COLUMN_WIDTH,
  HTML_RENDER_FULLSCREEN_PARAM,
  htmlRenderFileName,
  htmlRenderFitHeight,
  type HtmlRenderRect,
  type HtmlRenderReference,
} from "@t3tools/shared/htmlRender";
import { T, useGT, Var } from "gt-react";
import { Maximize2Icon } from "lucide-react";
import {
  type ComponentProps,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type RefObject,
} from "react";

import { InlineReply, type ReplyTarget } from "~/extras/InlineReply";
import { readReplyCard, type ReplyCard } from "~/extras/inlineReply.logic";
import { useAssetUrlRefresh } from "~/assets/assetUrls";
import { useLongLivedAssetUrl } from "~/assets/longLivedAssetUrls";
import { useOpenAssetUrlState } from "~/assets/openAssetUrl";

import { HtmlRenderDocument } from "../files/BrowserDocumentFrame";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { readRenderHeights, rememberRenderHeight, renderHeightKey } from "./htmlRenderHeights";
import { HtmlRenderDialog } from "./HtmlRenderDialog";
import type { AssistantCitationHtmlRenderAnchor } from "~/lib/assistantTextSelection";
import { frameRectToHost, type HtmlRenderBridge } from "~/lib/htmlRenderSelection";
import { observeResize } from "~/lib/observeResize";
import {
  type HtmlRenderCiteActions,
  useHtmlRenderSelectionToolbar,
} from "./HtmlRenderSelectionToolbar";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

const MIN_URL_LIFE_MS = 5 * 60_000;

function fullscreenSrc(url: string) {
  const src = new URL(url, window.location.href);
  src.searchParams.set(HTML_RENDER_FULLSCREEN_PARAM, "");
  return src.href;
}

/** The full-screen page. One that a dropped connection left unfinished loads again afterwards. */
function ExpandedHtmlRender(
  props: Omit<ComponentProps<typeof HtmlRenderDialog>, "onComplete"> & {
    readonly environmentId: EnvironmentId;
    readonly resource: AssetResource;
  },
) {
  const { environmentId, resource, ...dialog } = props;
  const { assetUrl, reconnects } = useOpenAssetUrlState(environmentId, resource);
  const [page, setPage] = useState({ src: props.src, reconnects });
  const [completeSrc, setCompleteSrc] = useState<string | null>(null);
  if (page.reconnects !== reconnects && page.src !== completeSrc && assetUrl._tag === "Success") {
    setPage({ src: assetUrl.url, reconnects });
  }
  return (
    <HtmlRenderDialog
      {...dialog}
      src={fullscreenSrc(page.src)}
      bridge={dialog.bridge ? { ...dialog.bridge, url: page.src } : undefined}
      onComplete={() => setCompleteSrc(page.src)}
    />
  );
}

export function HtmlRenderFrame(props: {
  readonly environmentId: EnvironmentId;
  readonly htmlRender: HtmlRenderReference;
  readonly replyOrigin?: ReplyTarget | undefined;
  readonly threadRef: ScopedThreadRef | undefined;
  readonly onFullscreenChange?: (fullscreen: boolean) => void;
  /** Lets the reader cite text selected in the page. */
  readonly cite?: HtmlRenderCiteActions | undefined;
  /** Reaches the page's selection bridge, once the page has loaded. */
  readonly bridgeRef?: RefObject<HtmlRenderBridge | null> | undefined;
}) {
  const gt = useGT();
  const [card, setCard] = useState<ReplyCard | null>(null);
  const onMarkup = (html: string | null) => setCard(html === null ? null : readReplyCard(html));
  const { attachmentId, title } = props.htmlRender;
  const [width, setWidth] = useState(HTML_RENDER_COLUMN_WIDTH);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [contentHeight, setContentHeight] = useState<number>();
  const [remembered] = useState(readRenderHeights);
  const knownHeight =
    contentHeight ?? remembered.get(renderHeightKey(props.environmentId, attachmentId, width));
  const height = htmlRenderFitHeight(props.htmlRender, width, knownHeight);
  const fileName = htmlRenderFileName(title);
  const resource = {
    _tag: "attachment" as const,
    attachmentId,
    fileName,
    mimeType: "text/html",
    disposition: "inline" as const,
  };
  // The frame keeps the first URL it loads, so later mints do not reload the page.
  const [loaded, setLoaded] = useState<{ src: string; expiresAt: number } | null>(null);
  const assetUrl = useLongLivedAssetUrl(loaded === null ? props.environmentId : null, resource);
  if (loaded === null && assetUrl._tag === "Success") {
    setLoaded({ src: assetUrl.url, expiresAt: assetUrl.expiresAt });
  }
  const src = loaded?.src ?? null;
  const failed = loaded === null && assetUrl._tag === "Failure";
  const documentBridgeRef = useRef<HtmlRenderBridge | null>(null);
  // Requests made before the asset URL resolves wait for the document's bridge.
  const waitingRef = useRef<Array<(bridge: HtmlRenderBridge | null) => void>>([]);
  const attachDocumentBridge = (bridge: HtmlRenderBridge | null) => {
    documentBridgeRef.current = bridge;
    if (bridge !== null) for (const resume of waitingRef.current.splice(0)) resume(bridge);
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- settles reveal requests a frame that never loaded can no longer answer
  useEffect(() => {
    const waiting = waitingRef.current;
    return () => {
      for (const resume of waiting.splice(0)) resume(null);
    };
  }, []);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- settles reveal requests queued before the page's URL failed, which no document will answer
  useEffect(() => {
    if (!failed) return;
    for (const resume of waitingRef.current.splice(0)) resume(null);
  }, [failed]);
  const bridge: HtmlRenderBridge = {
    clearSelection: () => documentBridgeRef.current?.clearSelection(),
    highlight: (selector) =>
      documentBridgeRef.current?.highlight(selector) ??
      // A page that failed to load never mounts its document, so nothing would answer.
      (failed ? Promise.resolve({ found: false, unavailable: true } as const) : null) ??
      new Promise((resolve) => {
        waitingRef.current.push((ready) =>
          resolve(ready ? ready.highlight(selector) : { found: false, unavailable: true }),
        );
      }),
  };
  useImperativeHandle(props.bridgeRef, () => bridge);
  const sourceAnchor = (
    quoteRect: HtmlRenderRect | null,
  ): AssistantCitationHtmlRenderAnchor | null => {
    const frame = frameRef.current;
    const box = boxRef.current;
    const source = box?.closest<HTMLElement>("[data-assistant-citation-source]");
    const viewport = box?.closest<HTMLElement>("[data-assistant-citation-viewport]");
    if (!frame || !source || !viewport) return null;
    let rect = quoteRect;
    return {
      kind: "html-render",
      source,
      frame,
      viewport,
      bridge: {
        clearSelection: bridge.clearSelection,
        highlight: async (selector) => {
          const result = await bridge.highlight(selector);
          if (result.rect) rect = result.rect;
          return result;
        },
      },
      rect: () => {
        const frameRect = frame.getBoundingClientRect();
        if (rect) {
          const quote = frameRectToHost(rect, frameRect, 1);
          return new DOMRect(
            quote.left,
            quote.top,
            quote.right - quote.left,
            quote.bottom - quote.top,
          );
        }
        // Until the page reports where the quote is, the editor opens at the frame's visible top.
        const visible = viewport.getBoundingClientRect();
        const top = Math.min(Math.max(frameRect.top, visible.top), frameRect.bottom);
        return new DOMRect(frameRect.left, top, frameRect.width, 0);
      },
    };
  };
  const selectionToolbar = useHtmlRenderSelectionToolbar({
    frameRef,
    bridgeRef: documentBridgeRef,
    zoom: 1,
    getBounds: () =>
      boxRef.current?.closest<HTMLElement>("[data-assistant-citation-viewport]") ?? null,
    actions: props.cite,
    sourceAnchor: (selection) => sourceAnchor(selection.rects.at(-1) ?? null),
  });
  const observeBox = (box: HTMLDivElement) => {
    boxRef.current = box;
    setWidth(box.clientWidth);
    return observeResize(box, ([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
  };
  const refresh = useAssetUrlRefresh(props.environmentId, resource);
  // The page's URL, re-signed when the first one has too little life left to load the page now.
  const freshSrc = async () =>
    loaded !== null && loaded.expiresAt - Date.now() > MIN_URL_LIFE_MS
      ? loaded.src
      : await refresh().catch(() => null);
  // The plain asset URL; the dialog adds the bridge, or falls back to the fullscreen param.
  const [expandedSrc, setExpandedSrc] = useState<string | null>(null);
  const { onFullscreenChange } = props;
  // Tied to the viewer's lifetime: unmounting while expanded must still release
  // the timeline's follow pin, which a close handler alone never reaches.
  const expanded = expandedSrc !== null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds the parent's fullscreen pin while expanded and releases it on collapse or unmount
  useEffect(() => {
    if (!expanded) return;
    onFullscreenChange?.(true);
    return () => onFullscreenChange?.(false);
  }, [expanded, onFullscreenChange]);

  const frame = (
    <div ref={observeBox} className="group/html-render relative" style={{ height }}>
      {src !== null ? (
        <>
          <HtmlRenderDocument
            src={src}
            // The bridge also answers citation reveals, so any page in a thread loads it.
            bridge={
              props.threadRef ? { url: src, fullscreen: false, freshSrc, onMarkup } : undefined
            }
            title={title}
            threadRef={props.threadRef}
            frameRef={frameRef}
            bridgeRef={attachDocumentBridge}
            onSelection={selectionToolbar.onSelection}
            className="block size-full"
            containScroll
            awaitingHeight={knownHeight === undefined}
            onContentHeight={(displayHeight, measured) => {
              // Older published pages only send a height.
              rememberRenderHeight(
                renderHeightKey(props.environmentId, attachmentId, measured.width ?? width),
                measured.height,
              );
              setContentHeight(displayHeight);
            }}
            onFullscreenChange={onFullscreenChange}
          />
          <div className="absolute end-2 top-2 flex gap-1 opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover/html-render:opacity-100 pointer-coarse:opacity-100">
            <SharedTooltipTrigger
              render={
                <Button
                  aria-label={gt`Open full screen`}
                  size="icon-xs"
                  variant="glass"
                  onClick={async () => {
                    const url = await freshSrc();
                    if (url !== null) setExpandedSrc(url);
                    else
                      toastManager.add({
                        type: "error",
                        title: gt`Page unavailable`,
                        description: gt`Reconnect to the environment and try again.`,
                      });
                  }}
                />
              }
              label={
                <>
                  <T>Open full screen</T>
                </>
              }
              side="left"
            >
              <Maximize2Icon className="size-3.5" />
            </SharedTooltipTrigger>
          </div>
          {expandedSrc !== null ? (
            <ExpandedHtmlRender
              environmentId={props.environmentId}
              resource={resource}
              src={expandedSrc}
              bridge={
                props.threadRef
                  ? {
                      url: expandedSrc,
                      freshSrc: async () => {
                        const url = await freshSrc();
                        return url === null ? null : fullscreenSrc(url);
                      },
                    }
                  : undefined
              }
              htmlRender={props.htmlRender}
              threadRef={props.threadRef}
              onClose={() => setExpandedSrc(null)}
              {...(props.cite
                ? { cite: { ...props.cite, inlineSourceAnchor: () => sourceAnchor(null) } }
                : {})}
            />
          ) : null}
          {selectionToolbar.toolbar}
        </>
      ) : failed ? (
        // Unselectable, so the chat's toolbar never offers to cite this host text as the page.
        <p className="flex size-full select-none items-center justify-center text-muted-foreground text-xs">
          <T>
            Unable to load <Var>{title}</Var>
          </T>
        </p>
      ) : null}
    </div>
  );
  return (
    <>
      {frame}
      {card && props.replyOrigin && !expanded ? (
        <InlineReply origin={props.replyOrigin} card={card} />
      ) : null}
    </>
  );
}

import {
  T3_CODE_DARK_THEME_COLORS,
  T3_CODE_LIGHT_THEME_COLORS,
  type ThemeAppearance,
  type ThemeColors,
} from "./themePalettes.ts";
import { EVENT_CODE_SHORTCUT_KEYS } from "./keybindings.ts";
import {
  ASSISTANT_CITATION_CONTEXT_LENGTH,
  ASSISTANT_CITATION_MAX_TEXT_LENGTH,
} from "@t3tools/contracts";
import {
  ASSISTANT_TEXT_BLOCK_SELECTOR,
  ASSISTANT_TEXT_EXCLUDED_SELECTOR,
  type AssistantTextSelector,
} from "./assistantCitations.ts";

export const HTML_RENDER_TOOL_NAME = "html_render";
export const HTML_RENDER_MIN_HEIGHT = 80;
export const HTML_RENDER_MAX_HEIGHT = 2000;
// A client fits the frame to the live page up to this height. It only stops a
// page that grows with its frame, since vh units are rejected at publish.
export const HTML_RENDER_MAX_FIT_HEIGHT = 20_000;
export const HTML_RENDER_MAX_TITLE_LENGTH = 200;

export interface HtmlRenderReference {
  readonly attachmentId: string;
  readonly title: string;
  readonly height: number;
  readonly heights?: ReadonlyArray<readonly [width: number, height: number]>;
}

export const HTML_RENDER_MEASURE_WIDTHS = [320, 375, 430, 520, 640, 728, 860, 1000, 1144] as const;

export const HTML_RENDER_COLUMN_WIDTH = 728;

const MAX_MEASURED_HEIGHTS = 24;

function readMeasuredHeights(value: unknown) {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_MEASURED_HEIGHTS) {
    return undefined;
  }
  const heights = value.flatMap((entry) =>
    Array.isArray(entry) &&
    entry.length === 2 &&
    Number.isInteger(entry[0]) &&
    entry[0] >= 1 &&
    entry[0] <= 10_000 &&
    typeof entry[1] === "number" &&
    Number.isFinite(entry[1])
      ? [[entry[0] as number, clampHtmlRenderHeight(entry[1])] as const]
      : [],
  );
  return heights.length === value.length
    ? [...heights].sort((left, right) => left[0] - right[0])
    : undefined;
}

export function readHtmlRenderReference(value: unknown): HtmlRenderReference | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { attachmentId, title, height, heights } = value as Record<string, unknown>;
  if (
    typeof attachmentId !== "string" ||
    attachmentId.length === 0 ||
    attachmentId.length > 256 ||
    typeof title !== "string" ||
    typeof height !== "number" ||
    !Number.isFinite(height)
  ) {
    return undefined;
  }
  const measured = readMeasuredHeights(heights);
  return {
    attachmentId,
    title: title.trim().slice(0, HTML_RENDER_MAX_TITLE_LENGTH) || "HTML",
    height: clampHtmlRenderHeight(height),
    ...(measured === undefined ? {} : { heights: measured }),
  };
}

export function htmlRenderReferencesEqual(left: HtmlRenderReference, right: HtmlRenderReference) {
  return (
    left.attachmentId === right.attachmentId &&
    left.title === right.title &&
    left.height === right.height &&
    (left.heights ?? []).length === (right.heights ?? []).length &&
    (left.heights ?? []).every(
      ([width, height], index) =>
        right.heights?.[index]?.[0] === width && right.heights[index][1] === height,
    )
  );
}

// Use the taller neighboring measurement because breakpoints can select either height.
function measuredHeight(heights: NonNullable<HtmlRenderReference["heights"]>, width: number) {
  const above = heights.findIndex(([measuredWidth]) => measuredWidth >= width);
  if (above === -1) return heights[heights.length - 1]![1];
  const low = heights[above]![0] === width ? above : Math.max(0, above - 1);
  return Math.max(heights[low]![1], heights[above]![1]);
}

/**
 * A page even a few pixels taller than its frame scrolls inside it and takes
 * the reader's scroll, so the frame fits the page. A client that measured the
 * live page passes `contentHeight`, which wins over the agent's height: client
 * fonts often wrap the page taller than the server or agent measured it.
 */
export function htmlRenderFrameHeight(
  reference: HtmlRenderReference,
  width: number,
  contentHeight?: number,
) {
  if (contentHeight !== undefined) {
    return Math.min(
      HTML_RENDER_MAX_FIT_HEIGHT,
      Math.max(HTML_RENDER_MIN_HEIGHT, Math.ceil(contentHeight)),
    );
  }
  const heights = reference.heights;
  if (heights === undefined || heights.length === 0) {
    return clampHtmlRenderHeight(reference.height);
  }
  const cap =
    measuredHeight(heights, HTML_RENDER_COLUMN_WIDTH) > reference.height
      ? reference.height
      : HTML_RENDER_MAX_HEIGHT;
  return clampHtmlRenderHeight(Math.min(cap, measuredHeight(heights, width)));
}

export function htmlRenderFileName(title: string) {
  const name = title
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120)
    .replace(/\p{Surrogate}$/u, "")
    .trim();
  return `${name || "Page"}.html`;
}

export function clampHtmlRenderHeight(height: number): number {
  return Math.min(HTML_RENDER_MAX_HEIGHT, Math.max(HTML_RENDER_MIN_HEIGHT, Math.round(height)));
}

export interface HtmlRenderFonts {
  readonly sans: string;
  readonly mono: string;
}

export const HTML_RENDER_DEFAULT_FONTS: HtmlRenderFonts = {
  sans: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
  // Concrete names only: some engines alias `ui-monospace` to the proportional UI font.
  mono: '"SF Mono", "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace',
};

/** Arial-metric substitutes keep measured wrapping close to client system fonts. */
export const HTML_RENDER_MEASURE_FONTS: HtmlRenderFonts = {
  sans: '"Liberation Sans", Arimo, Arial, Helvetica, sans-serif',
  mono: '"Liberation Mono", Cousine, Menlo, Consolas, monospace',
};

export interface HtmlRenderTheme {
  readonly appearance: ThemeAppearance;
  readonly variables: Readonly<Record<string, string>>;
}

const FIXED_COLORS = {
  light: {
    success: "#10b981",
    successForeground: "#047857",
    info: "#3b82f6",
    infoForeground: "#1d4ed8",
    chart: ["#0d9488", "#d97706", "#9333ea", "#e11d48", "#65a30d"],
  },
  dark: {
    success: "#10b981",
    successForeground: "#34d399",
    info: "#3b82f6",
    infoForeground: "#60a5fa",
    chart: ["#2dd4bf", "#fbbf24", "#c084fc", "#fb7185", "#a3e635"],
  },
} as const;

type Rgb = readonly [number, number, number];

function parseHexColor(color: string): Rgb | undefined {
  if (!/^#[0-9a-f]{6}$/iu.test(color)) return undefined;
  const channel = (offset: number) => Number.parseInt(color.slice(offset, offset + 2), 16);
  return [channel(1), channel(3), channel(5)];
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((value) => {
    const scaled = value / 255;
    return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const [first, second] = [luminance(a), luminance(b)];
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

/** Moves `color` toward white or black until lines drawn with it reach WCAG's 3:1 on `background`. */
function graphicColorOn(color: string, background: string): string {
  const ink = parseHexColor(color);
  const paper = parseHexColor(background);
  if (ink === undefined || paper === undefined || contrastRatio(ink, paper) >= 3) return color;
  const target = contrastRatio([255, 255, 255], paper) >= contrastRatio([0, 0, 0], paper) ? 255 : 0;
  let mixed = ink;
  for (let step = 1; step <= 20 && contrastRatio(mixed, paper) < 3; step += 1) {
    const toward = (value: number) => Math.round(value + ((target - value) * step) / 20);
    mixed = [toward(ink[0]), toward(ink[1]), toward(ink[2])];
  }
  return `#${mixed.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

/** Uses app tokens, except --accent is the brand color rather than a neutral hover surface. */
export function htmlRenderTheme(
  colors: ThemeColors,
  appearance: ThemeAppearance,
  fonts: HtmlRenderFonts = HTML_RENDER_DEFAULT_FONTS,
): HtmlRenderTheme {
  const fixed = FIXED_COLORS[appearance];
  const accent = graphicColorOn(colors.accent, colors.canvas);
  return {
    appearance,
    variables: {
      "--background": colors.canvas,
      "--foreground": colors.text,
      "--muted": colors.muted,
      "--muted-foreground": colors.mutedForeground,
      "--card": colors.surface,
      "--card-foreground": colors.text,
      "--popover": colors.surfaceOverlay,
      "--popover-foreground": colors.text,
      "--secondary": colors.secondary,
      "--secondary-foreground": colors.secondaryForeground,
      "--border": colors.border,
      "--input": colors.input,
      "--ring": colors.focus,
      "--primary": colors.messageAction,
      "--primary-foreground": colors.messageActionForeground,
      "--accent": accent,
      "--accent-foreground": colors.accentForeground,
      "--accent-surface": colors.accentSurface,
      "--accent-surface-foreground": colors.accentSurfaceForeground,
      "--destructive": colors.error,
      "--destructive-foreground": colors.errorForeground,
      "--destructive-surface": colors.errorSurface,
      "--warning": colors.warning,
      "--warning-foreground": colors.warningForeground,
      "--warning-surface": colors.warningSurface,
      "--success": fixed.success,
      "--success-foreground": fixed.successForeground,
      "--info": fixed.info,
      "--info-foreground": fixed.infoForeground,
      "--code-background": colors.codeBackground,
      "--code-foreground": colors.codeForeground,
      "--chart-1": accent,
      ...Object.fromEntries(fixed.chart.map((color, index) => [`--chart-${index + 2}`, color])),
      "--radius": "0.625rem",
      "--font-sans": fonts.sans,
      "--font-mono": fonts.mono,
    },
  };
}

export const HTML_RENDER_THEME_GUIDE = [
  "Use theme CSS variables on :root, not fixed colors:",
  "--background, --foreground, --muted, --card, --popover, --secondary, --border, --ring, --primary, --accent, --destructive, --warning, --success, --info, --code-background",
  "(most have a matching -foreground; accent, destructive, and warning also have -surface),",
  "--chart-1 to --chart-6, --radius, --font-sans, --font-mono.",
  "The base sheet sets background, text, and font.",
].join(" ");

export const HTML_RENDER_LAYOUT_GUIDE = [
  `Frame width is reply width (${HTML_RENDER_COLUMN_WIDTH}px desktop, about 360px phones), on the thread background.`,
  "Leave html, body, and the outer element with no background color, no outer card, border, banner title, or side padding. This wins over any rule that sets a page background.",
  "T3 adds an overridable 8px html gutter for selection rings and shadows. Use fluid widths within it.",
  "A box that needs its own background gets 16px padding and var(--radius) corners. Give charts fixed pixel heights.",
  "Let content set the height. Do not use vh units or height:100% on html or body. Both are rejected or loop.",
].join(" ");

const HOST_CONTEXT_CHANGED_METHOD = "ui/notifications/host-context-changed";
const OPEN_LINK_METHOD = "ui/open-link";
const SIZE_CHANGED_METHOD = "ui/notifications/size-changed";
// Custom bridge forwards app shortcuts because focused frames otherwise capture them.
const SHORTCUTS_METHOD = "t3/notifications/shortcuts";
const KEY_DOWN_METHOD = "t3/notifications/keydown";
const OPEN_IMAGE_METHOD = "t3/notifications/open-image";

export const HTML_RENDER_FULLSCREEN_PARAM = "t3-fullscreen";

// Served with the fullscreen document so previously published pages get the bridge too.
export const HTML_RENDER_ESCAPE_SCRIPT = `<script>
if (window.parent !== window) {
  window.addEventListener("keydown", (event) => {
    if (!event.isTrusted || event.key !== "Escape" || event.isComposing || event.repeat ||
        document.fullscreenElement || document.querySelector(":modal")) return;
    // Register during capture to run after the page's existing bubble listeners.
    const forward = (bubbled) => {
      if (bubbled !== event || event.defaultPrevented || event.cancelBubble) return;
      window.parent.postMessage({
        jsonrpc: "2.0",
        method: ${JSON.stringify(KEY_DOWN_METHOD)},
        params: { key: event.key, code: event.code },
      }, "*");
    };
    window.addEventListener("keydown", forward);
    setTimeout(() => window.removeEventListener("keydown", forward));
  }, true);
}
</script>`;

const SELECTION_CHANGED_METHOD = "t3/notifications/selection-changed";
const CLEAR_SELECTION_METHOD = "t3/notifications/clear-selection";
const HIGHLIGHT_QUOTE_METHOD = "t3/notifications/highlight-quote";
const HIGHLIGHT_RESULT_METHOD = "t3/notifications/highlight-result";
const HTML_RENDER_MAX_SELECTION_RECTS = 32;
const HTML_RENDER_MAX_HIGHLIGHT_ID_LENGTH = 64;
// One unit over the cite limit, so the host can offer "Shorten selection".
const HTML_RENDER_MAX_SELECTION_TEXT = ASSISTANT_CITATION_MAX_TEXT_LENGTH + 1;
/** Matches the host's citation reveal, so a quote in a page flashes as long as one in a reply. */
const HTML_RENDER_HIGHLIGHT_MS = 2_400;

/**
 * Added by the client to pages it loads with htmlRenderBridgedPage. It reports the reader's
 * selection as a quote selector and paints a cited quote. Its text walk follows the host's
 * (apps/web/src/lib/assistantTextSelection.ts), and also skips text the page does not render;
 * capture and reveal both use it, so a quote's offsets resolve in the page that made it.
 */
// The tags stay outside String.raw: bundlers rewrite "</script>" in literals to "<\/script>", which a
// raw template would keep.
export const HTML_RENDER_SELECTION_SCRIPT = `<script>${String.raw`
(() => {
  if (window.parent === window || window.__t3Selection) return;
  window.__t3Selection = 1;
  const host = window.parent;
  const EXCLUDED = ${JSON.stringify(ASSISTANT_TEXT_EXCLUDED_SELECTOR)};
  const BLOCK = ${JSON.stringify(ASSISTANT_TEXT_BLOCK_SELECTOR)};
  const CONTEXT = ${ASSISTANT_CITATION_CONTEXT_LENGTH};
  const MAX_TEXT = ${HTML_RENDER_MAX_SELECTION_TEXT};
  const MAX_RECTS = ${HTML_RENDER_MAX_SELECTION_RECTS};
  const HIGHLIGHT = "t3-render-citation";
  const style = document.createElement("style");
  style.textContent = "::highlight(" + HIGHLIGHT + "){background-color:rgb(250 204 21 / 0.45);color:inherit}";
  (document.head || document.documentElement).appendChild(style);
  const send = (method, params) => host.postMessage({ jsonrpc: "2.0", method, params }, "*");

  // A quote holds only text the reader can see: CSS can hide text that the DOM still holds,
  // such as a closed tab panel or <details> body, and native copy leaves it out too.
  // display:contents has no box of its own, so checkVisibility reports it hidden; its children
  // are checked instead.
  const rendered = (element) => {
    const style = getComputedStyle(element);
    if (style.display === "contents") return true;
    return element.checkVisibility
      ? element.checkVisibility({ opacityProperty: true })
      : style.display !== "none";
  };
  // A closed <details> shows only its summary; checkVisibility misses text slotted straight in.
  const closedDetails = (element) => element.tagName === "DETAILS" && !element.open;
  const shown = (text) => {
    let element = text.parentElement;
    if (!element || closedDetails(element) || getComputedStyle(element).visibility !== "visible") {
      return false;
    }
    while (element && getComputedStyle(element).display === "contents") element = element.parentElement;
    return !element || rendered(element);
  };

  const readText = (root) => {
    const parts = [];
    const chunks = [];
    let length = 0;
    let separator = false;
    const append = (node, text) => {
      if (separator && length > 0) {
        parts.push("\n");
        length += 1;
      }
      separator = false;
      chunks.push({ node, start: length, end: length + text.length });
      parts.push(text);
      length += text.length;
    };
    // visibility:hidden is inherited but a child can undo it, so it is read per element.
    const visit = (node, visible) => {
      if (node.nodeType === 3) {
        if (visible && node.length > 0) append(node, node.data);
        return;
      }
      if (node.nodeType !== 1 || node.matches(EXCLUDED) || !rendered(node)) return;
      const block = node.matches(BLOCK);
      if (block || node.tagName === "BR") separator = true;
      const childrenVisible = getComputedStyle(node).visibility === "visible";
      const closed = closedDetails(node);
      for (const child of node.childNodes) {
        if (!closed || (child.nodeType === 1 && child.tagName === "SUMMARY")) {
          visit(child, childrenVisible);
        }
      }
      if (block) separator = true;
    };
    visit(root, true);
    return { text: parts.join(""), chunks };
  };

  const collapse = (text) => text.replace(/\s+/g, " ");
  const splitsPair = (text, offset) => {
    const before = text.charCodeAt(offset - 1);
    const after = text.charCodeAt(offset);
    return before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff;
  };
  const createSelector = (text, rawStart, rawEnd) => {
    const quote = text.slice(rawStart, rawEnd);
    if (quote.trim().length === 0) return null;
    const normalized = collapse(text);
    let start = collapse(text.slice(0, rawStart)).length;
    if (rawStart > 0 && /\s/.test(text[rawStart - 1]) && /\s/.test(text[rawStart])) start -= 1;
    const end = collapse(text.slice(0, rawEnd)).length;
    let prefixStart = Math.max(0, start - CONTEXT);
    let suffixEnd = Math.min(normalized.length, end + CONTEXT);
    if (splitsPair(normalized, prefixStart)) prefixStart += 1;
    if (splitsPair(normalized, suffixEnd)) suffixEnd -= 1;
    return {
      text: quote,
      start,
      end,
      prefix: normalized.slice(prefixStart, start),
      suffix: normalized.slice(end, suffixEnd),
    };
  };

  const unselectable = (text) =>
    !!text.parentElement && getComputedStyle(text.parentElement).userSelect === "none";
  // A paragraph selection can end at the next block's offset 0; walk to the text actually selected.
  const boundary = (range, node, last) => {
    if (!range.intersectsNode(node)) return null;
    if (node.nodeType === 3) {
      const start = node === range.startContainer ? range.startOffset : 0;
      const end = node === range.endContainer ? range.endOffset : node.length;
      return start < end && !unselectable(node) && shown(node) ? node : null;
    }
    for (
      let child = last ? node.lastChild : node.firstChild;
      child !== null;
      child = last ? child.previousSibling : child.nextSibling
    ) {
      const found = boundary(range, child, last);
      if (found !== null) return found;
    }
    return null;
  };
  const excluded = (text) => !!text.parentElement && !!text.parentElement.closest(EXCLUDED);

  const capture = () => {
    const root = document.body;
    const selection = document.getSelection();
    if (!root || !selection || selection.isCollapsed || selection.rangeCount !== 1) return null;
    const range = selection.getRangeAt(0).cloneRange();
    const first = boundary(range, range.commonAncestorContainer, false);
    const last = boundary(range, range.commonAncestorContainer, true);
    if (first === null || last === null || !root.contains(first) || !root.contains(last)) {
      return null;
    }
    range.setStart(first, first === range.startContainer ? range.startOffset : 0);
    range.setEnd(last, last === range.endContainer ? range.endOffset : last.length);
    if (range.collapsed || excluded(first) || excluded(last)) return null;
    const stream = readText(root);
    let rawStart = null;
    let rawEnd = 0;
    for (const chunk of stream.chunks) {
      if (!range.intersectsNode(chunk.node)) continue;
      const start = range.startContainer === chunk.node ? range.startOffset : 0;
      const end = range.endContainer === chunk.node ? range.endOffset : chunk.end - chunk.start;
      if (start === end) continue;
      if (rawStart === null) rawStart = chunk.start + start;
      rawEnd = chunk.start + end;
    }
    if (rawStart === null) return null;
    const selector = createSelector(stream.text, rawStart, rawEnd);
    if (selector === null) return null;
    const rects = [];
    for (const rect of range.getClientRects()) {
      if (!(rect.width > 0 && rect.height > 0)) continue;
      const box = { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
      if (rects.length < MAX_RECTS) {
        rects.push(box);
        continue;
      }
      const tail = rects[MAX_RECTS - 1];
      tail.left = Math.min(tail.left, box.left);
      tail.top = Math.min(tail.top, box.top);
      tail.right = Math.max(tail.right, box.right);
      tail.bottom = Math.max(tail.bottom, box.bottom);
    }
    if (rects.length === 0) return null;
    const block = (first.parentElement && first.parentElement.closest(BLOCK)) || root;
    return {
      ...selector,
      text: selector.text.slice(0, MAX_TEXT),
      rects,
      anchorLeft: block.getBoundingClientRect().left,
    };
  };

  let frame = 0;
  let pointerDown = false;
  let reportedNull = false;
  const report = () => {
    frame = 0;
    if (pointerDown) return;
    let selection = null;
    try {
      selection = capture();
    } catch {}
    if (selection === null && reportedNull) return;
    reportedNull = selection === null;
    send(${JSON.stringify(SELECTION_CHANGED_METHOD)}, { selection });
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(report);
  };
  const release = () => {
    pointerDown = false;
    schedule();
  };
  document.addEventListener("selectionchange", schedule);
  addEventListener("pointerdown", () => { pointerDown = true; }, true);
  addEventListener("pointerup", release, true);
  addEventListener("pointercancel", release, true);
  addEventListener("keyup", schedule, true);
  addEventListener("scroll", () => {
    const selection = document.getSelection();
    if (selection && !selection.isCollapsed) schedule();
  }, { capture: true, passive: true });

  const findQuote = (text, selector) => {
    const normalized = collapse(text);
    const quote = collapse(String(selector.text));
    if (quote.trim().length === 0) return null;
    const prefix = collapse(String(selector.prefix));
    const suffix = collapse(String(selector.suffix));
    const matchesContext = (start, end) =>
      normalized.slice(Math.max(0, start - prefix.length), start) === prefix &&
      normalized.slice(end, end + suffix.length) === suffix;
    let match =
      Number.isSafeInteger(selector.start) &&
      Number.isSafeInteger(selector.end) &&
      selector.start >= 0 &&
      selector.end - selector.start === quote.length &&
      normalized.slice(selector.start, selector.end) === quote &&
      matchesContext(selector.start, selector.end)
        ? { start: selector.start, end: selector.end }
        : null;
    let onlyQuote = null;
    let count = 0;
    for (let start = normalized.indexOf(quote); start !== -1; start = normalized.indexOf(quote, start + 1)) {
      const end = start + quote.length;
      count += 1;
      onlyQuote = { start, end };
      if (!matchesContext(start, end)) continue;
      if (match !== null && match.start !== start) return null;
      match = { start, end };
    }
    return match || (count === 1 ? onlyQuote : null);
  };
  const rawOffset = (text, normalizedOffset) => {
    let offset = 0;
    for (const match of text.matchAll(/\s+|\S+/g)) {
      const whitespace = /\s/.test(match[0][0]);
      const length = whitespace ? 1 : match[0].length;
      if (normalizedOffset <= offset + length) {
        return match.index + (whitespace && normalizedOffset > offset ? match[0].length : normalizedOffset - offset);
      }
      offset += length;
    }
    return text.length;
  };
  const resolveQuote = (selector) => {
    const stream = readText(document.body);
    const match = findQuote(stream.text, selector);
    if (match === null) return null;
    const start = rawOffset(stream.text, match.start);
    const end = rawOffset(stream.text, match.end);
    const first = stream.chunks.find((chunk) => chunk.end > start);
    const last = stream.chunks.findLast((chunk) => chunk.start < end);
    if (!first || !last) return null;
    const range = document.createRange();
    range.setStart(first.node, Math.max(0, start - first.start));
    range.setEnd(last.node, Math.min(last.node.length, end - last.start));
    return range.collapsed ? null : range;
  };
  // A page taller than its frame, or a quote in the page's own scroll box, needs scrolling before
  // the quote is measured. This moves the quote itself into view, not its element, which can be
  // the scroll box. Scroll offsets set inside the page never move the host.
  const nearest = (start, end, low, high) =>
    start < low ? start - low : end > high ? Math.min(end - high, start - low) : 0;
  const scrollIntoPage = (range) => {
    const page = document.scrollingElement || document.documentElement;
    for (let element = range.startContainer.parentElement; element; element = element.parentElement) {
      const isPage = element === page;
      const style = getComputedStyle(element);
      const canY = isPage || /auto|scroll|overlay/.test(style.overflowY);
      const canX = isPage || /auto|scroll|overlay/.test(style.overflowX);
      if (!isPage && element === document.body) continue;
      if ((!canY || element.scrollHeight <= element.clientHeight) &&
          (!canX || element.scrollWidth <= element.clientWidth)) {
        if (isPage) break;
        continue;
      }
      const quote = range.getBoundingClientRect();
      const box = isPage
        ? { top: 0, left: 0 }
        : (() => {
            const rect = element.getBoundingClientRect();
            return { top: rect.top + element.clientTop, left: rect.left + element.clientLeft };
          })();
      const height = isPage ? innerHeight : element.clientHeight;
      const width = isPage ? innerWidth : element.clientWidth;
      const top = canY ? nearest(quote.top, quote.bottom, box.top, box.top + height) : 0;
      const left = canX ? nearest(quote.left, quote.right, box.left, box.left + width) : 0;
      if (top || left) (isPage ? window : element).scrollBy({ top, left, behavior: "instant" });
      if (isPage) break;
    }
  };
  let clearHighlight = 0;
  const highlight = (params) => {
    let range = null;
    try {
      if (document.body) range = resolveQuote(params);
    } catch {}
    const result = { id: params.id, found: range !== null };
    if (range !== null) {
      if (window.CSS && CSS.highlights && window.Highlight) {
        CSS.highlights.set(HIGHLIGHT, new Highlight(range));
        clearTimeout(clearHighlight);
        clearHighlight = setTimeout(() => CSS.highlights.delete(HIGHLIGHT), ${HTML_RENDER_HIGHLIGHT_MS});
      }
      scrollIntoPage(range);
      const box = range.getBoundingClientRect();
      result.rect = { left: box.left, top: box.top, right: box.right, bottom: box.bottom };
    }
    send(${JSON.stringify(HIGHLIGHT_RESULT_METHOD)}, result);
  };
  addEventListener("message", (event) => {
    const data = event.data;
    const params = data && data.params;
    if (event.source !== host || !data || data.jsonrpc !== "2.0") return;
    if (data.method === ${JSON.stringify(CLEAR_SELECTION_METHOD)}) {
      const selection = document.getSelection();
      if (selection) selection.removeAllRanges();
    } else if (
      data.method === ${JSON.stringify(HIGHLIGHT_QUOTE_METHOD)} &&
      params &&
      typeof params.id === "string"
    ) {
      highlight(params);
    }
  });
})();
`}</script>`;

const BLOCKED_METHOD = "t3/notifications/blocked";

// A srcdoc page inherits the app's CSP; the first violation asks the client to load the page's own
// URL instead. font-src violations are ignored so missing remote fonts fall back to system fonts
// without dropping the selection bridge.
const BLOCKED_LISTENER = `addEventListener("securitypolicyviolation",function f(e){var d=e.effectiveDirective||e.violatedDirective||"";if(d==="font-src")return;removeEventListener("securitypolicyviolation",f);if(parent!==window)parent.postMessage({jsonrpc:"2.0",method:${JSON.stringify(BLOCKED_METHOD)}},"*");});`;

// Where the publish-time bootstrap starts; the client's markup goes right before it.
const BOOTSTRAP_START = '<style id="t3-theme">';
// The publish-time bootstrap reads and rewrites the URL itself, so the scans skip it.
const BOOTSTRAP_MARKUP = /<style id="t3-theme">[\s\S]*?<\/style><script>[\s\S]*?<\/script>/;
const URL_STATE = /location\.hash|hashchange|:target\b|history\.(?:push|replace)State/;
// A URL starting with `//` after `=`, a quote, a backtick or `(`: an attribute, a CSS url(), a
// string. It cannot resolve against about:srcdoc and fails without a CSP report, so the scan is
// broad; a false match only costs the bridge. A `//` URL the page builds at run time is missed.
const PROTOCOL_RELATIVE = /[=("'`]\s*\/\/[^\s/"'`)\\]/;
// The page's own <base> would lose to the client's, which keeps in-page links in the page.
const OWN_BASE = /<base\b/i;
// Remote scripts, stylesheets and module imports, which an app CSP restricting script-src or
// style-src blocks. A miss only costs a reload: the blocked report still catches it.
const REMOTE_RESOURCE =
  /<script\b(?:[^"'<>]|"[^"]*"|'[^']*')*?\ssrc\s*=\s*["']?\s*(?:https?:)?\/\/|<link\b(?:[^"'<>]|"[^"]*"|'[^']*')*?\shref\s*=\s*["']?\s*(?:https?:)?\/\/|@import\b|\bimport\s*(?:\(\s*|[\w$*{},\s]{0,500}?\bfrom\s*)["'](?:https?:)?\/\//i;

/**
 * True when the page must load from its own URL, without the client's bridge: it has no
 * publish-time bootstrap, keeps state in its URL, has `//` URLs or its own <base>, which need the
 * page's real URL, or loads remote code or styles that a restrictive app CSP (`restrictiveCsp`)
 * would block.
 */
export function htmlRenderNeedsOwnUrl(
  html: string,
  options: { readonly restrictiveCsp: boolean },
): boolean {
  if (!html.includes(BOOTSTRAP_START)) return true;
  const page = html.replace(BOOTSTRAP_MARKUP, "");
  return (
    URL_STATE.test(page) ||
    PROTOCOL_RELATIVE.test(page) ||
    OWN_BASE.test(page) ||
    (options.restrictiveCsp && REMOTE_RESOURCE.test(page))
  );
}

/**
 * The page as a sandboxed srcdoc document with the client's bridges. Ahead of the bootstrap: a
 * <base> keeping in-page links in the page, the theme fragment, the blocked report. After the
 * page: the fullscreen Escape and selection bridges. Null when the page has no bootstrap.
 */
export function htmlRenderBridgedPage(
  html: string,
  options: { readonly fullscreen: boolean; readonly fragment: string },
): string | null {
  const at = html.indexOf(BOOTSTRAP_START);
  if (at === -1) return null;
  const fragment = JSON.stringify(options.fragment).replace(/</g, "\\u003c");
  return (
    html.slice(0, at) +
    `<base href="about:srcdoc"><script>try{history.replaceState(null,"",${fragment});}catch(e){}${BLOCKED_LISTENER}</script>` +
    html.slice(at) +
    (options.fullscreen ? HTML_RENDER_ESCAPE_SCRIPT : "") +
    HTML_RENDER_SELECTION_SCRIPT
  );
}

export function isHtmlRenderBlocked(data: unknown): boolean {
  if (typeof data !== "object" || data === null) return false;
  const { jsonrpc, method } = data as Record<string, unknown>;
  return jsonrpc === "2.0" && method === BLOCKED_METHOD;
}

export interface HtmlRenderRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** A selection inside a page, in the page's own text stream and frame-viewport pixels. */
export interface HtmlRenderSelection extends AssistantTextSelector {
  readonly rects: ReadonlyArray<HtmlRenderRect>;
  readonly anchorLeft: number;
}

function readHtmlRenderRect(value: unknown): HtmlRenderRect | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { left, top, right, bottom } = value as Record<string, unknown>;
  if (
    typeof left !== "number" ||
    typeof top !== "number" ||
    typeof right !== "number" ||
    typeof bottom !== "number" ||
    ![left, top, right, bottom].every(Number.isFinite) ||
    right <= left ||
    bottom <= top
  ) {
    return undefined;
  }
  return { left, top, right, bottom };
}

/** Undefined when the message is not a valid selection report, null when the page cleared it. */
export function readHtmlRenderSelection(data: unknown): HtmlRenderSelection | null | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const { jsonrpc, method, params } = data as Record<string, unknown>;
  if (jsonrpc !== "2.0" || method !== SELECTION_CHANGED_METHOD) return undefined;
  if (typeof params !== "object" || params === null) return undefined;
  const { selection } = params as Record<string, unknown>;
  if (selection === null) return null;
  if (typeof selection !== "object" || selection === undefined) return undefined;
  const { text, start, end, prefix, suffix, rects, anchorLeft } = selection as Record<
    string,
    unknown
  >;
  if (
    typeof text !== "string" ||
    text.length === 0 ||
    text.length > HTML_RENDER_MAX_SELECTION_TEXT ||
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    (start as number) < 0 ||
    (end as number) <= (start as number) ||
    typeof prefix !== "string" ||
    prefix.length > ASSISTANT_CITATION_CONTEXT_LENGTH ||
    typeof suffix !== "string" ||
    suffix.length > ASSISTANT_CITATION_CONTEXT_LENGTH ||
    typeof anchorLeft !== "number" ||
    !Number.isFinite(anchorLeft) ||
    !Array.isArray(rects) ||
    rects.length === 0 ||
    rects.length > HTML_RENDER_MAX_SELECTION_RECTS
  ) {
    return undefined;
  }
  const boxes = rects.flatMap((rect: unknown) => readHtmlRenderRect(rect) ?? []);
  if (boxes.length !== rects.length) return undefined;
  return {
    text,
    start: start as number,
    end: end as number,
    prefix,
    suffix,
    rects: boxes,
    anchorLeft,
  };
}

export function readHtmlRenderHighlightResult(
  data: unknown,
): { readonly id: string; readonly found: boolean; readonly rect?: HtmlRenderRect } | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const { jsonrpc, method, params } = data as Record<string, unknown>;
  if (jsonrpc !== "2.0" || method !== HIGHLIGHT_RESULT_METHOD) return undefined;
  if (typeof params !== "object" || params === null) return undefined;
  const { id, found, rect } = params as Record<string, unknown>;
  if (
    typeof id !== "string" ||
    id.length === 0 ||
    id.length > HTML_RENDER_MAX_HIGHLIGHT_ID_LENGTH ||
    typeof found !== "boolean"
  ) {
    return undefined;
  }
  const box = found ? readHtmlRenderRect(rect) : undefined;
  return box === undefined ? { id, found } : { id, found, rect: box };
}

export function htmlRenderClearSelectionMessage() {
  return { jsonrpc: "2.0", method: CLEAR_SELECTION_METHOD, params: {} } as const;
}

export function htmlRenderHighlightMessage(id: string, selector: AssistantTextSelector) {
  const { text, start, end, prefix, suffix } = selector;
  return {
    jsonrpc: "2.0",
    method: HIGHLIGHT_QUOTE_METHOD,
    params: { id, text, start, end, prefix, suffix },
  } as const;
}

export function readHtmlRenderContentHeight(data: unknown): number | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const { jsonrpc, method, params } = data as Record<string, unknown>;
  if (jsonrpc !== "2.0" || method !== SIZE_CHANGED_METHOD) return undefined;
  const height =
    typeof params === "object" && params !== null
      ? (params as { height?: unknown }).height
      : undefined;
  return typeof height === "number" && Number.isFinite(height) && height > 0 ? height : undefined;
}

export function readHtmlRenderLinkRequest(data: unknown):
  | {
      readonly id: string | number;
      readonly url: string;
      readonly metaKey: boolean;
      readonly ctrlKey: boolean;
    }
  | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const { jsonrpc, id, method, params } = data as Record<string, unknown>;
  if (jsonrpc !== "2.0" || method !== OPEN_LINK_METHOD) return undefined;
  if (typeof id !== "string" && typeof id !== "number") return undefined;
  if (typeof params !== "object" || params === null) return undefined;
  const { url, metaKey, ctrlKey } = params as Record<string, unknown>;
  return typeof url === "string" && /^https?:\/\//i.test(url)
    ? { id, url, metaKey: metaKey === true, ctrlKey: ctrlKey === true }
    : undefined;
}

interface HtmlRenderImage {
  readonly src: string;
  readonly name: string;
}

function readHtmlRenderImage(src: unknown, name: unknown): HtmlRenderImage | undefined {
  if (typeof src !== "string" || !/^(?:https?:\/\/|data:image\/)/i.test(src)) return undefined;
  const trimmed = typeof name === "string" ? name.trim() : "";
  // The page sends any alt text; never end the label on half an emoji.
  const last = trimmed.charCodeAt(HTML_RENDER_MAX_TITLE_LENGTH - 1);
  const end = HTML_RENDER_MAX_TITLE_LENGTH - (last >= 0xd800 && last <= 0xdbff ? 1 : 0);
  const label = trimmed.slice(0, end);
  return { src, name: label || "Image" };
}

/**
 * Published local images arrive as `data:image/` URLs. `images` and `index` carry the
 * page's other images; a page bootstrapped by an older server sends only `src` and `name`.
 */
export function readHtmlRenderImageRequest(
  data: unknown,
): { readonly images: ReadonlyArray<HtmlRenderImage>; readonly index: number } | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const { jsonrpc, method, params } = data as Record<string, unknown>;
  if (jsonrpc !== "2.0" || method !== OPEN_IMAGE_METHOD) return undefined;
  if (typeof params !== "object" || params === null) return undefined;
  const { src, name, images, index } = params as Record<string, unknown>;
  const clicked = readHtmlRenderImage(src, name);
  if (clicked === undefined) return undefined;
  const gallery: HtmlRenderImage[] = [];
  let at = -1;
  if (Array.isArray(images)) {
    images.forEach((entry: unknown, position) => {
      if (typeof entry !== "object" || entry === null) return;
      const image = readHtmlRenderImage(
        (entry as Record<string, unknown>).src,
        (entry as Record<string, unknown>).name,
      );
      if (image === undefined) return;
      if (position === index) at = gallery.length;
      gallery.push(image);
    });
  }
  return at >= 0 && gallery[at]?.src === clicked.src
    ? { images: gallery, index: at }
    : { images: [clicked], index: 0 };
}

export function readHtmlRenderKeyDown(data: unknown):
  | {
      readonly key: string;
      readonly code: string;
      readonly metaKey: boolean;
      readonly ctrlKey: boolean;
      readonly shiftKey: boolean;
      readonly altKey: boolean;
      readonly repeat: boolean;
    }
  | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const { jsonrpc, method, params } = data as Record<string, unknown>;
  if (jsonrpc !== "2.0" || method !== KEY_DOWN_METHOD) return undefined;
  if (typeof params !== "object" || params === null) return undefined;
  const { key, code, metaKey, ctrlKey, shiftKey, altKey, repeat } = params as Record<
    string,
    unknown
  >;
  if (typeof key !== "string" || typeof code !== "string") return undefined;
  return {
    key,
    code,
    metaKey: metaKey === true,
    ctrlKey: ctrlKey === true,
    shiftKey: shiftKey === true,
    altKey: altKey === true,
    repeat: repeat === true,
  };
}

export interface HtmlRenderShortcut {
  readonly key: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}

export function htmlRenderShortcutsMessage(
  shortcuts: ReadonlyArray<HtmlRenderShortcut>,
  blocked: ReadonlyArray<HtmlRenderShortcut>,
) {
  return { jsonrpc: "2.0", method: SHORTCUTS_METHOD, params: { shortcuts, blocked } } as const;
}

export function htmlRenderResult(id: string | number) {
  return { jsonrpc: "2.0", id, result: {} } as const;
}

const THEME_FRAGMENT_KEY = "t3-theme";

export function htmlRenderThemeFragment(theme: HtmlRenderTheme): string {
  return `#${THEME_FRAGMENT_KEY}=${encodeURIComponent(JSON.stringify(theme))}`;
}

const CONTAIN_SCROLL_FRAGMENT_KEY = "t3-contain-scroll";

/** Appended after the theme fragment for a frame whose page must not scroll the host. */
export const HTML_RENDER_CONTAIN_SCROLL_FRAGMENT = `&${CONTAIN_SCROLL_FRAGMENT_KEY}`;

export function htmlRenderThemeMessage(theme: HtmlRenderTheme) {
  return {
    jsonrpc: "2.0",
    method: HOST_CONTEXT_CHANGED_METHOD,
    params: { theme: theme.appearance, styles: { variables: theme.variables } },
  } as const;
}

const BASE_CSS =
  "html{box-sizing:border-box;padding:8px;background:var(--background);color:var(--foreground);font-family:var(--font-sans);font-size:14px;line-height:1.5;-webkit-font-smoothing:antialiased;-webkit-text-size-adjust:100%;scrollbar-width:none}" +
  "html::-webkit-scrollbar{display:none}body{margin:0}code,kbd,pre,samp{font-family:var(--font-mono)}" +
  // Focus outlines paint inside the element, so the frame edge never clips them.
  ":where(:focus-visible){outline:2px solid var(--ring)}:focus-visible{outline-width:2px!important;outline-offset:-2px!important}" +
  ":where(img:not(a[href] img,button img)){cursor:zoom-in}";

function rootRule(theme: HtmlRenderTheme): string {
  const declarations = Object.entries(theme.variables)
    .map(([name, value]) => `${name}:${value};`)
    .join("");
  return `:root{color-scheme:${theme.appearance};${declarations}}`;
}

// Native scrollIntoView also scrolls every scroller outside a framed page, such as the chat around an
// inline render. In a contained frame, it scrolls each scroller inside the page and then the page's own
// viewport, innermost first, aligning the target as the browser would (block, inline, scroll-margin,
// scroll-padding, clamped offsets), and stops there. A fixed target or ancestor leaves the viewport alone.
const CONTAINED_SCROLL_INTO_VIEW = `Element.prototype.scrollIntoView=function(v){var o=v!==null&&(typeof v==="object"||typeof v==="function")?v:{block:v===undefined||v===null||v?"start":"end"},B=o.block||"start",I=o.inline||"nearest",H=o.behavior||"auto",m=function(z){return parseFloat(z)||0;},g=getComputedStyle(this),r=this.getBoundingClientRect(),t=r.top-m(g.scrollMarginTop),b=r.bottom+m(g.scrollMarginBottom),l=r.left-m(g.scrollMarginLeft),R=r.right+m(g.scrollMarginRight),x=0,y=0,e=this,f=g.position==="fixed",d=function(a,z,lo,hi,k){var L=z-a>hi-lo;return k==="start"?a-lo:k==="end"?z-hi:k==="center"?(a+z-lo-hi)/2:a<lo&&z>hi?0:a<lo?L?z-hi:a-lo:z>hi?L?a-lo:z-hi:0;},w=function(top,left,c,s,go){var p=function(n){return m(s["scrollPadding"+n]);},n=s.direction==="rtl"?c.clientWidth-c.scrollWidth:0,dy=d(t-y,b-y,top+p("Top"),top+c.clientHeight-p("Bottom"),B),dx=d(l-x,R-x,left+p("Left"),left+c.clientWidth-p("Right"),I);dy=Math.max(-c.scrollTop,Math.min(c.scrollHeight-c.clientHeight-c.scrollTop,dy));dx=Math.max(n-c.scrollLeft,Math.min(n+c.scrollWidth-c.clientWidth-c.scrollLeft,dx));if(dx||dy)go({left:dx,top:dy,behavior:H});x+=dx;y+=dy;},u=document.scrollingElement||document.documentElement;while(!f){e=e.parentElement||(e.getRootNode&&e.getRootNode().host);if(!e)break;if(e===u||e===document.documentElement)continue;var h=getComputedStyle(document.documentElement),s=getComputedStyle(e),c=e.getBoundingClientRect();if(e===document.body&&h.overflowX+h.overflowY==="visiblevisible")continue;if(/auto|scroll|hidden/.test(s.overflowX+s.overflowY))w(c.top+e.clientTop,c.left+e.clientLeft,e,s,e.scrollBy.bind(e));f=s.position==="fixed";}if(!f)w(0,0,u,getComputedStyle(u),window.scrollBy.bind(window));};`;

const openImageListener = (post: (message: string) => string) =>
  `window.addEventListener("click",function(e){var t=e.composedPath()[0],u;if(!e.isTrusted||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||!t||t.tagName!=="IMG"||t.closest("a[href],button"))return;u=t.currentSrc||t.src;if(u)setTimeout(function(){var g=[],i=-1;if(e.defaultPrevented)return;Array.prototype.forEach.call(document.images,function(m){var v=m.currentSrc||m.src;if(!v||m.closest("a[href],button"))return;if(m===t)i=g.length;g.push({src:v,name:m.alt||m.title||""});});${post(`{jsonrpc:"2.0",method:${JSON.stringify(OPEN_IMAGE_METHOD)},params:{src:u,name:t.alt||t.title||"",images:g,index:i}}`)};});});`;

// Apply overridable theme CSS before paint and strip the fragment before routing; framed navigation uses the client.
// Forward shortcuts after page handlers; text fields retain their keys.
const BOOTSTRAP_SCRIPT = `(function(){var s=document.getElementById("t3-theme"),n=0,P=/[#&]${CONTAIN_SCROLL_FRAGMENT_KEY}(?:&|$)/.test(location.hash);if(!s)return;var b=${JSON.stringify(BASE_CSS)};function a(t){if(!t||typeof t!=="object"||!t.variables||typeof t.variables!=="object")return;var c=":root{color-scheme:"+(t.appearance==="light"?"light":"dark")+";";for(var k in t.variables){if(/^--[a-z0-9-]+$/.test(k))c+=k+":"+String(t.variables[k]).replace(/[;{}<>]/g,"")+";";}s.textContent=c+"}"+b;}try{var m=/[#&]${THEME_FRAGMENT_KEY}=([^&]*)/.exec(location.hash);if(m){a(JSON.parse(decodeURIComponent(m[1])));history.replaceState(history.state,"",location.pathname+location.search);}}catch(e){}window.addEventListener("message",function(e){var d=e.data,p=d&&d.params;if(d&&d.jsonrpc==="2.0"&&d.method===${JSON.stringify(HOST_CONTEXT_CHANGED_METHOD)}&&p&&p.styles)a({appearance:p.theme,variables:p.styles.variables});});document.addEventListener("click",function(e){var l=e.isTrusted?e.composedPath().find(function(t){return t&&t.matches&&t.matches("a[href]");}):null,u;if(!l)return;try{u=new URL(l.getAttribute("href"),document.baseURI);}catch(x){return;}if(!/^https?:$/.test(u.protocol)||u.href.split("#")[0]===location.href.split("#")[0])return;if(window.parent!==window){e.preventDefault();window.parent.postMessage({jsonrpc:"2.0",id:"t3-link-"+(++n),method:${JSON.stringify(OPEN_LINK_METHOD)},params:{url:u.href,metaKey:e.metaKey,ctrlKey:e.ctrlKey}},"*");}else{l.setAttribute("target","_blank");l.setAttribute("rel","noopener");}},true);document.addEventListener("click",function(e){var t=e.composedPath()[0],l=t&&t.closest?t.closest("label,a[href],button,input,select,textarea"):null,c=l&&l.tagName==="LABEL"?l.control:null;if(e.isTrusted&&c&&document.activeElement!==c)c.focus({preventScroll:true});},true);if(window.parent!==window){if(P){${CONTAINED_SCROLL_INTO_VIEW}}var h,o,z=function(){var r=document.documentElement,v=Math.ceil(r.scrollHeight>r.clientHeight?r.scrollHeight:r.getBoundingClientRect().height);if(v===h)return;h=v;window.parent.postMessage({jsonrpc:"2.0",method:${JSON.stringify(SIZE_CHANGED_METHOD)},params:{height:v}},"*");};if(window.ResizeObserver){o=new ResizeObserver(z);o.observe(document.documentElement);}document.addEventListener("DOMContentLoaded",function(){if(o&&document.body)o.observe(document.body);z();});window.addEventListener("load",z);${openImageListener((message) => `window.parent.postMessage(${message},"*")`)}var K=[],B=[],C=${JSON.stringify(EVENT_CODE_SHORTCUT_KEYS)};window.addEventListener("message",function(e){var d=e.data,p=d&&d.params;if(e.source===window.parent&&d&&d.jsonrpc==="2.0"&&d.method===${JSON.stringify(SHORTCUTS_METHOD)}&&p&&Array.isArray(p.shortcuts)&&Array.isArray(p.blocked)){K=p.shortcuts;B=p.blocked;}});window.addEventListener("keydown",function(e){var t=e.composedPath()[0],c=e.code||"",l=e.key.toLowerCase(),x=/^[a-z]$/.test(l)?[l]:[l,(e.key.length===1||e.key==="Dead")&&/^Key[A-Z]$/.test(c)?c.slice(3).toLowerCase():"",l==="+"&&!e.shiftKey&&!e.altKey&&!/^Digit/.test(c)?"":C.hasOwnProperty(c)?C[c]:""],f,m=function(s){return s&&s.metaKey===e.metaKey&&s.ctrlKey===e.ctrlKey&&s.shiftKey===e.shiftKey&&s.altKey===e.altKey&&x.indexOf(s.key)>-1;};if(!e.isTrusted||e.isComposing||e.getModifierState("AltGraph")&&!/^[a-z0-9]$/i.test(e.key)||t&&(t.isContentEditable||/^(?:INPUT|TEXTAREA|SELECT)$/.test(t.tagName))||!K.some(m)||B.some(m))return;f=function(v){window.removeEventListener("keydown",f);if(v!==e||e.defaultPrevented)return;e.preventDefault();window.parent.postMessage({jsonrpc:"2.0",method:${JSON.stringify(KEY_DOWN_METHOD)},params:{key:e.key,code:e.code,metaKey:e.metaKey,ctrlKey:e.ctrlKey,shiftKey:e.shiftKey,altKey:e.altKey,repeat:e.repeat}},"*");};window.addEventListener("keydown",f);setTimeout(function(){window.removeEventListener("keydown",f);});},true);}})();`;

/**
 * A native WebView loads the render as its top page, where the bootstrap's frame bridge stays off.
 * Inject this there and read its messages with `readHtmlRenderImageRequest`.
 */
export const HTML_RENDER_NATIVE_OPEN_IMAGE_SCRIPT = `(function(){${openImageListener((message) => `window.ReactNativeWebView.postMessage(JSON.stringify(${message}))`)}})();true;`;

// The tag patterns below stop at the next `<` outside a quoted value, so matching stays linear in
// the length of the document.
function hasViewportMeta(markup: string): boolean {
  for (const [, attrs = ""] of markup.matchAll(/<meta(?=[\s/])((?:[^"'<>]|"[^"]*"|'[^']*')*)>/gi)) {
    for (const [, attrName, doubleQuoted, singleQuoted, unquoted] of attrs.matchAll(
      /([^\s"'/<=>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g,
    )) {
      if (attrName?.toLowerCase() === "name") {
        const value = doubleQuoted ?? singleQuoted ?? unquoted;
        if (value?.toLowerCase() === "viewport") return true;
        break;
      }
    }
  }
  return false;
}

function bootstrapMarkup(markup: string): string {
  const dark = htmlRenderTheme(T3_CODE_DARK_THEME_COLORS, "dark");
  const light = htmlRenderTheme(T3_CODE_LIGHT_THEME_COLORS, "light");
  const defaultCss = `${rootRule(dark)}@media (prefers-color-scheme: light){${rootRule(light)}}${BASE_CSS}`;
  return [
    /<meta\s[^<>]*charset/i.test(markup.slice(0, 4096)) ? "" : '<meta charset="utf-8">',
    hasViewportMeta(markup)
      ? ""
      : '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<style id="t3-theme">${defaultCss}</style>`,
    `<script>${BOOTSTRAP_SCRIPT}</script>`,
  ].join("");
}

// Blank inert content without shifting offsets so it cannot receive the bootstrap.
const blankNonMarkup = (html: string) => {
  const scan = html.replace(
    /<!--(?:-?>|[\s\S]*?(?:--!?>|$))|<(script|style|textarea|title|xmp|iframe|noembed|noframes|noscript)\b[\s\S]*?(?:<\/\1\s*>|$)|<plaintext\b[\s\S]*$/gi,
    (match) => " ".repeat(match.length),
  );
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  let at = 0;
  for (const match of scan.matchAll(/<(\/?)template(?:\s(?:[^"'<>]|"[^"]*"|'[^']*')*)?\/?>/gi)) {
    if (!match[1]) {
      if (depth++ === 0) start = match.index;
    } else if (depth > 0 && --depth === 0) {
      const end = match.index + match[0].length;
      parts.push(scan.slice(at, start), " ".repeat(end - start));
      at = end;
    }
  }
  if (depth > 0) {
    parts.push(scan.slice(at, start), " ".repeat(scan.length - start));
    at = scan.length;
  }
  parts.push(scan.slice(at));
  return parts.join("");
};

export function injectHtmlRenderBootstrap(html: string): string {
  const scan = blankNonMarkup(html);
  const markup = bootstrapMarkup(scan);
  const headOpen = /<head(?:\s(?:[^"'<>]|"[^"]*"|'[^']*')*)?>/i.exec(scan);
  if (headOpen) {
    const at = headOpen.index + headOpen[0].length;
    return html.slice(0, at) + markup + html.slice(at);
  }
  const htmlOpen = /<html(?:\s(?:[^"'<>]|"[^"]*"|'[^']*')*)?>/i.exec(scan);
  if (htmlOpen) {
    const at = htmlOpen.index + htmlOpen[0].length;
    return `${html.slice(0, at)}<head>${markup}</head>${html.slice(at)}`;
  }
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html);
  if (doctype) {
    const at = doctype[0].length;
    return `${html.slice(0, at)}<head>${markup}</head>${html.slice(at)}`;
  }
  return `<!doctype html><head>${markup}</head>${html}`;
}

const FILE_PREVIEW_SCROLL_METHOD = "t3/notifications/file-preview-scroll";
const FILE_PREVIEW_RESTORE_SCROLL_METHOD = "t3/file-preview/restore-scroll";
const FILE_PREVIEW_SCROLL_RESTORED_METHOD = "t3/notifications/file-preview-scroll-restored";

export interface FilePreviewScroll {
  readonly x: number;
  readonly y: number;
}

/**
 * Appended after a served workspace page so it lands at the end of the body without changing
 * the doctype. A preview frame is an opaque origin, so only the page can report and restore its
 * scroll position across the reload that follows each workspace change.
 */
export const FILE_PREVIEW_SCROLL_SCRIPT = `<script>(function(){var p=window.parent,f=0;if(p===window)return;addEventListener("scroll",function(){if(!f)f=requestAnimationFrame(function(){f=0;p.postMessage({jsonrpc:"2.0",method:${JSON.stringify(FILE_PREVIEW_SCROLL_METHOD)},params:{x:scrollX,y:scrollY}},"*");});},{passive:true});addEventListener("message",function(e){var d=e.data,q=d&&d.params;if(e.source!==p||!d||d.jsonrpc!=="2.0"||d.method!==${JSON.stringify(FILE_PREVIEW_RESTORE_SCROLL_METHOD)}||!q||typeof q.x!=="number"||typeof q.y!=="number")return;scrollTo({left:q.x,top:q.y,behavior:"instant"});p.postMessage({jsonrpc:"2.0",method:${JSON.stringify(FILE_PREVIEW_SCROLL_RESTORED_METHOD)}},"*");});})();</script>`;

export function readFilePreviewScroll(data: unknown): FilePreviewScroll | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const { jsonrpc, method, params } = data as Record<string, unknown>;
  if (jsonrpc !== "2.0" || method !== FILE_PREVIEW_SCROLL_METHOD) return undefined;
  if (typeof params !== "object" || params === null) return undefined;
  const { x, y } = params as Record<string, unknown>;
  return typeof x === "number" && Number.isFinite(x) && typeof y === "number" && Number.isFinite(y)
    ? { x, y }
    : undefined;
}

export function isFilePreviewScrollRestored(data: unknown): boolean {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as Record<string, unknown>).jsonrpc === "2.0" &&
    (data as Record<string, unknown>).method === FILE_PREVIEW_SCROLL_RESTORED_METHOD
  );
}

export function filePreviewRestoreScrollMessage(scroll: FilePreviewScroll) {
  return {
    jsonrpc: "2.0",
    method: FILE_PREVIEW_RESTORE_SCROLL_METHOD,
    params: { x: scroll.x, y: scroll.y },
  } as const;
}

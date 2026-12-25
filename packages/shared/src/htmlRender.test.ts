import { describe, expect, it } from "vite-plus/test";

import {
  HTML_RENDER_ESCAPE_SCRIPT,
  HTML_RENDER_SELECTION_SCRIPT,
  htmlRenderBridgedPage,
  htmlRenderNeedsOwnUrl,
  htmlRenderFrameHeight,
  htmlRenderFitHeight,
  injectHtmlRenderBootstrap,
  readHtmlRenderHighlightResult,
  readHtmlRenderImageRequest,
  readHtmlRenderLinkRequest,
  readHtmlRenderSelection,
} from "./htmlRender.ts";
import { htmlRenderFromToolItem } from "./toolOutput.ts";

const reference = { attachmentId: "thread-abc-123.html", title: "Chart", height: 420 };

describe("htmlRenderFrameHeight", () => {
  const responsive = {
    attachmentId: "a",
    title: "Report",
    height: 600,
    heights: [
      [728, 350],
      [1000, 700],
      [1144, 250],
    ],
  } as const;

  it("preserves tall measurements through tool output while keeping scrolling frames capped", () => {
    const render = htmlRenderFromToolItem({
      toolName: "html_render",
      output: {
        htmlRender: {
          ...reference,
          height: 2000,
          heights: [
            [430, 7212],
            [520, 6156],
            [640, 5100],
            [728, 4572],
          ],
        },
      },
    })!;
    expect(htmlRenderFitHeight(render, 488)).toBe(6156);
    expect(htmlRenderFitHeight(render, 644)).toBe(5100);
    expect(htmlRenderFitHeight(render, 644, 5320)).toBe(5320);
    expect(htmlRenderFrameHeight(render, 488)).toBe(2000);
  });

  it("uses the last measured height at and above the widest sampled width", () => {
    expect(
      [1143, 1144, 1145, 1300].map((width) => htmlRenderFrameHeight(responsive, width)),
    ).toEqual([700, 250, 250, 250]);
  });
});

describe("injectHtmlRenderBootstrap", () => {
  it("puts the theme ahead of the page's own head content", () => {
    const html =
      "<!doctype html><html><head><style>:root{--background:red}</style></head><body>x</body></html>";
    const injected = injectHtmlRenderBootstrap(html);
    const themeAt = injected.indexOf('<style id="t3-theme">');
    expect(themeAt).toBeGreaterThan(injected.indexOf("<head>"));
    expect(themeAt).toBeLessThan(injected.indexOf(":root{--background:red}"));
    expect(injected).toContain('<meta charset="utf-8">');
    expect(injected).toContain('name="viewport"');
  });

  it("wraps fragments without a head and keeps existing meta tags", () => {
    const fragment =
      '<meta charset="utf-8"><meta data-if="a<b" name="viewport" content="width=device-width"><p>hi</p>';
    const injected = injectHtmlRenderBootstrap(fragment);
    expect(injected.startsWith("<!doctype html><head>")).toBe(true);
    expect(injected.match(/charset/g)).toHaveLength(1);
    expect(injected.match(/name="viewport"/g)).toHaveLength(1);
    expect(injected.endsWith("<p>hi</p>")).toBe(true);
  });

  it.each(["<!-->", "<!--->", "<!-- x --!>"])(
    "finds the head and viewport after the comment %s",
    (comment) => {
      const html = `${comment}<html><head><meta name="viewport" content="width=1"></head><body><!-- --></body></html>`;
      const injected = injectHtmlRenderBootstrap(html);
      expect(injected.indexOf('<meta charset="utf-8">')).toBe(
        html.indexOf("<head>") + "<head>".length,
      );
      expect(injected.match(/name="viewport"/g)).toHaveLength(1);
    },
  );
});

describe("readHtmlRenderLinkRequest", () => {
  it("accepts only http(s) URLs in an MCP Apps ui/open-link request", () => {
    const link = (url: unknown, modifiers = {}) => ({
      jsonrpc: "2.0",
      id: 1,
      method: "ui/open-link",
      params: { url, ...modifiers },
    });
    expect(readHtmlRenderLinkRequest(link("https://example.com/a"))).toEqual({
      id: 1,
      url: "https://example.com/a",
      metaKey: false,
      ctrlKey: false,
    });
    expect(
      readHtmlRenderLinkRequest(link("https://example.com/a", { metaKey: true, ctrlKey: "yes" })),
    ).toEqual({ id: 1, url: "https://example.com/a", metaKey: true, ctrlKey: false });
    expect(readHtmlRenderLinkRequest(link("javascript:alert(1)"))).toBeUndefined();
    expect(readHtmlRenderLinkRequest(link("file:///etc/passwd"))).toBeUndefined();
    expect(
      readHtmlRenderLinkRequest({
        jsonrpc: "2.0",
        method: "ui/open-link",
        params: { url: "https://example.com" },
      }),
    ).toBeUndefined();
    expect(
      readHtmlRenderLinkRequest({ type: "t3-html-render-link", url: "https://example.com" }),
    ).toBeUndefined();
  });
});

describe("readHtmlRenderImageRequest", () => {
  it("accepts http(s) and inline image URLs in an open-image notification", () => {
    const image = (params: unknown) => ({
      jsonrpc: "2.0",
      method: "t3/notifications/open-image",
      params,
    });
    expect(
      readHtmlRenderImageRequest(image({ src: "data:image/png;base64,AA", name: " Chart " })),
    ).toEqual({ images: [{ src: "data:image/png;base64,AA", name: "Chart" }], index: 0 });
    expect(readHtmlRenderImageRequest(image({ src: "https://example.com/a.png" }))).toEqual({
      images: [{ src: "https://example.com/a.png", name: "Image" }],
      index: 0,
    });
    const boundaryImage = readHtmlRenderImageRequest(
      image({ src: "https://example.com/a.png", name: "a".repeat(199) + "😀" }),
    );
    expect(boundaryImage?.images[0]?.name.isWellFormed()).toBe(true);
    expect(boundaryImage?.images[0]?.name).toBe("a".repeat(199));
    const modifiedEmoji = readHtmlRenderImageRequest(
      image({ src: "https://example.com/a.png", name: "a".repeat(197) + "👍🏽" }),
    );
    expect(modifiedEmoji?.images[0]?.name).toBe("a".repeat(197));
    expect(readHtmlRenderImageRequest(image({ src: "javascript:alert(1)" }))).toBeUndefined();
    expect(readHtmlRenderImageRequest(image({ src: "data:text/html,<p>" }))).toBeUndefined();
    expect(readHtmlRenderImageRequest(image({ src: "blob:null/1" }))).toBeUndefined();
  });

  it("opens an image the page rendered from an octet-stream data URL", () => {
    const src = "data:application/octet-stream;base64,/9j/4AAQSkZJRg==";
    expect(
      readHtmlRenderImageRequest({
        jsonrpc: "2.0",
        method: "t3/notifications/open-image",
        params: { src, name: "Photo", images: [{ src, name: "Photo" }], index: 0 },
      }),
    ).toEqual({ images: [{ src, name: "Photo" }], index: 0 });
    for (const generic of ["data:binary/octet-stream;base64,AA", "data:;base64,AA"]) {
      expect(
        readHtmlRenderImageRequest({
          jsonrpc: "2.0",
          method: "t3/notifications/open-image",
          params: { src: generic },
        }),
      ).toEqual({ images: [{ src: generic, name: "Image" }], index: 0 });
    }
  });
});

describe("readHtmlRenderSelection", () => {
  const rect = { left: 10, top: 20, right: 110, bottom: 40 };
  const selection = {
    text: "quoted text",
    start: 4,
    end: 15,
    prefix: "The ",
    suffix: " here",
    rects: [rect],
    anchorLeft: 8,
  };
  const report = (value: unknown, method = "t3/notifications/selection-changed") => ({
    jsonrpc: "2.0",
    method,
    params: { selection: value },
  });

  it("accepts a page selection and a cleared one, and drops forged reports", () => {
    expect(readHtmlRenderSelection(report(selection))).toEqual(selection);
    expect(readHtmlRenderSelection(report(null))).toBeNull();
    for (const forged of [
      { ...selection, rects: Array.from({ length: 33 }, () => rect) },
      { ...selection, rects: [] },
      { ...selection, rects: [{ ...rect, right: Number.POSITIVE_INFINITY }] },
      { ...selection, rects: [{ ...rect, bottom: rect.top }] },
      { ...selection, end: selection.start },
      { ...selection, prefix: "p".repeat(33) },
      { ...selection, text: "" },
      { ...selection, text: "t".repeat(8_002) },
    ]) {
      expect(readHtmlRenderSelection(report(forged))).toBeUndefined();
    }
    expect(readHtmlRenderSelection(report({ ...selection, text: "t".repeat(8_001) }))).toEqual({
      ...selection,
      text: "t".repeat(8_001),
    });
    expect(
      readHtmlRenderSelection(report(selection, "t3/notifications/highlight-result")),
    ).toBeUndefined();
  });
});

describe("readHtmlRenderHighlightResult", () => {
  it("reads a highlight reply and its rect only when the quote was found", () => {
    const result = (params: unknown) => ({
      jsonrpc: "2.0",
      method: "t3/notifications/highlight-result",
      params,
    });
    const rect = { left: 0, top: 300, right: 200, bottom: 320 };
    expect(readHtmlRenderHighlightResult(result({ id: "h-1", found: true, rect }))).toEqual({
      id: "h-1",
      found: true,
      rect,
    });
    expect(readHtmlRenderHighlightResult(result({ id: "h-1", found: false, rect }))).toEqual({
      id: "h-1",
      found: false,
    });
    expect(readHtmlRenderHighlightResult(result({ id: 1, found: true }))).toBeUndefined();
    expect(readHtmlRenderHighlightResult(result({ id: "h-1", found: "yes" }))).toBeUndefined();
  });
});

describe("htmlRenderFromToolItem", () => {
  const result = { htmlRender: reference, message: "Rendered above your reply." };

  it("reads the reference from each provider's result envelope", () => {
    for (const [toolName, output] of [
      ["mcp__t3-code__html_render", [{ type: "text", text: JSON.stringify(result) }]],
      ["t3-code.html_render", { structuredContent: result, content: [] }],
      ["t3-code-thread_1_html_render", JSON.stringify(result)],
      ["html_render", result],
      // OpenCode 2 Code Mode reports a script's nested html_render call as one `execute` item.
      ["execute", JSON.stringify(result)],
      // Antigravity runs the `acp-mcp-call` terminal fallback and wraps its stdout.
      [
        "t3-code.html_render",
        {
          output: `Created At: 2026-11-19T02:54:02Z\nCompleted At: 2026-11-19T02:54:02Z\nCommand exited with code 0.\n\nCommand output:\n${JSON.stringify({ content: [], structuredContent: result, isError: false })}\r\n`,
          exit_code: 0,
        },
      ],
    ] as const) {
      expect(htmlRenderFromToolItem({ toolName, output })).toEqual(reference);
    }
  });
});

describe("htmlRenderBridgedPage", () => {
  const fragment = "#t3-theme=%7B%7D</script>";
  it("puts the base, fragment and blocked report ahead of the bootstrap, and the bridges last", () => {
    const page = injectHtmlRenderBootstrap(
      '<!doctype html><html><head lang="en"><title>x</title></head><body>x</body></html>',
    );
    const bridged = htmlRenderBridgedPage(page, { fullscreen: false, fragment })!;
    const at = page.indexOf('<style id="t3-theme">');
    expect(bridged.slice(0, at)).toBe(page.slice(0, at));
    expect(bridged.slice(at)).toMatch(
      /^<base href="about:srcdoc"><script>try\{history\.replaceState/,
    );
    // The fragment cannot close the script it sits in.
    expect(bridged).toContain('"#t3-theme=%7B%7D\\u003c/script>"');
    expect(bridged).toContain('if(d==="font-src")return;');
    expect(bridged.endsWith(`</html>${HTML_RENDER_SELECTION_SCRIPT}`)).toBe(true);
    expect(bridged).not.toContain(HTML_RENDER_ESCAPE_SCRIPT);
    expect(
      htmlRenderBridgedPage(page, { fullscreen: true, fragment })!.endsWith(
        `</html>${HTML_RENDER_ESCAPE_SCRIPT}${HTML_RENDER_SELECTION_SCRIPT}`,
      ),
    ).toBe(true);
    expect(
      htmlRenderBridgedPage("<p>no bootstrap</p>", { fullscreen: false, fragment }),
    ).toBeNull();
  });
});

describe("htmlRenderNeedsOwnUrl", () => {
  const page = (body: string) =>
    injectHtmlRenderBootstrap(`<!doctype html><html><body>${body}</body></html>`);
  const needsOwnUrl = (html: string, restrictiveCsp = false) =>
    htmlRenderNeedsOwnUrl(html, { restrictiveCsp });

  it.each([
    '<script src="https://cdn.jsdelivr.net/npm/chart.js"></script>',
    '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter">',
    "<style>@import url(x.css);</style>",
    '<script type="module">import { a } from "https://esm.sh/a";</script>',
    "<script type=module>await import('https://esm.sh/b')</script>",
  ])("flags %s under a restrictive CSP only", (body) => {
    expect(needsOwnUrl(page(body), true)).toBe(true);
    expect(needsOwnUrl(page(body))).toBe(false);
  });

  it.each([
    "<script type=module src=//unpkg.com/x.js></script>",
    '<img src="//cdn.example.com/a.png">',
    "<a href=//example.com/x>x</a>",
    "<div style=\"background:url('//cdn.example.com/b.png')\"></div>",
    "<style>.a { background: url(//cdn.example.com/b.png) }</style>",
    '<script>fetch("//api.example.com/data")</script>',
    "<script>const u = `//${host}/x`;</script>",
    '<base href="https://example.com/">',
    "<script>addEventListener('hashchange', show)</script>",
    "<script>tab = location.hash.slice(1)</script>",
    "<style>section:target { display: block }</style>",
    "<script>history.pushState(null, '', '?tab=2')</script>",
  ])("keeps %s on its own URL everywhere", (body) => {
    expect(needsOwnUrl(page(body))).toBe(true);
  });

  it.each([
    "<p>Report</p>",
    '<script>const src = "https://example.com";</script><img src="https://example.com/a.png">',
    '<a href="https://example.com">link</a><p>Data to import from https://x.com</p>',
    '<script>// a comment\nconst a = 1; // another\nconst b = "a // b";</script>',
    `<p>${"import ".repeat(20_000)}</p>`,
    `<p>="${" ".repeat(200_000)}</p>`,
  ])("bridges %s", (body) => {
    expect(needsOwnUrl(page(body), true)).toBe(false);
  });

  it("keeps a page without the bootstrap on its own URL", () => {
    expect(needsOwnUrl("<!doctype html><p>Report</p>")).toBe(true);
  });
});

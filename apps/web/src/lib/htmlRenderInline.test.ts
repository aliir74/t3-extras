import { injectHtmlRenderBootstrap, htmlRenderNeedsOwnUrl } from "@t3tools/shared/htmlRender";
import { describe, expect, it, vi } from "vite-plus/test";

import { clearHtmlRenderResourceCache, inlineHtmlRenderResources } from "./htmlRenderInline";

function mockFetch(
  routes: Readonly<Record<string, Response | (() => Response | Promise<Response>)>>,
) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    expect(init?.credentials).toBe("omit");
    expect(init?.mode).toBe("cors");
    const handler = routes[url];
    if (!handler) return new Response("Not Found", { status: 404 });
    return typeof handler === "function" ? await handler() : handler.clone();
  });
}

async function sriHash(alg: "SHA-256" | "SHA-384" | "SHA-512", text: string): Promise<string> {
  const digest = await crypto.subtle.digest(alg, new TextEncoder().encode(text));
  const prefix = alg.toLowerCase().replace("-", "");
  return `${prefix}-${Buffer.from(digest).toString("base64")}`;
}

describe("inlineHtmlRenderResources", () => {
  it("inlines remote and protocol-relative classic scripts, preserving attributes and defer order", async () => {
    clearHtmlRenderResourceCache();
    const fetch = mockFetch({
      "https://cdn.example.com/a.js": new Response('window.order.push("a");'),
      "https://cdn.example.com/b.js": new Response('window.order.push("b");'),
      "https://cdn.example.com/c.js": new Response('window.order.push("c");'),
      "https://cdn.example.com/d.js": new Response('window.order.push("d");'),
    });

    const html = [
      "<!doctype html><html><head>",
      '<script id="first" data-lib="a" src="https://cdn.example.com/a.js" crossorigin="anonymous" defer></script>',
      '<script src="//cdn.example.com/b.js" async></script>',
      '<script src="https://cdn.example.com/c.js"></script>',
      '<script id="second" src="https://cdn.example.com/d.js" defer></script>',
      "</head><body><p>Body</p></body></html>",
    ].join("");

    const result = await inlineHtmlRenderResources(html, { fetch, useCache: false });
    expect(result).not.toBeNull();
    // Normal and async scripts stay in <head> with fetch attributes stripped.
    expect(result).toContain(
      '<script>window.order.push("b");</script><script>window.order.push("c");</script></head>',
    );
    // Deferred scripts move before </body> in document order with non-fetch attributes kept.
    expect(result).toContain(
      '<p>Body</p><script id="first" data-lib="a">window.order.push("a");</script>\n<script id="second">window.order.push("d");</script>\n</body>',
    );
    expect(result).not.toContain("crossorigin");
    expect(result).not.toContain("defer");
    expect(result).not.toContain("async");
  });

  it("escapes </script inside inlined script bodies and </style inside styles", async () => {
    clearHtmlRenderResourceCache();
    const fetch = mockFetch({
      "https://cdn.example.com/lib.js": new Response('const s = "</script></SCRIPT>";'),
      "https://cdn.example.com/app.css": new Response(
        'body::after { content: "</style></STYLE>"; }',
      ),
    });

    const html =
      '<html><head><link rel="stylesheet" href="https://cdn.example.com/app.css"><script src="https://cdn.example.com/lib.js"></script></head><body></body></html>';
    const result = await inlineHtmlRenderResources(html, { fetch, useCache: false });
    expect(result).toContain('<script>const s = "<\\/script><\\/SCRIPT>";</script>');
    expect(result).toContain('<style>body::after { content: "<\\/style><\\/STYLE>"; }</style>');
  });

  it("falls back on module scripts with remote src or remote imports, and ignores commented tags", async () => {
    clearHtmlRenderResourceCache();
    const fetch = mockFetch({});

    expect(
      await inlineHtmlRenderResources(
        '<html><head><script type="module" src="https://esm.sh/chart.js"></script></head></html>',
        { fetch, useCache: false },
      ),
    ).toBeNull();
    expect(fetch).not.toHaveBeenCalled();

    const commented =
      '<html><head><!-- <script src="https://cdn.example.com/unused.js"></script> --></head><body>ok</body></html>';
    expect(await inlineHtmlRenderResources(commented, { fetch, useCache: false })).toBe(commented);
    expect(fetch).not.toHaveBeenCalled();

    const moduleImportPage = injectHtmlRenderBootstrap(
      '<!doctype html><html><head><script src="https://cdn.example.com/ok.js"></script></head><body><script type="module">import x from "https://esm.sh/x";</script></body></html>',
    );
    expect(
      await inlineHtmlRenderResources(moduleImportPage, {
        fetch,
        useCache: false,
        rejectRemaining: (skeleton) => htmlRenderNeedsOwnUrl(skeleton, { restrictiveCsp: true }),
      }),
    ).toBeNull();
    // Aborted before fetching because the remaining page still needs its own URL.
    expect(fetch).not.toHaveBeenCalled();
  });

  it("verifies SRI integrity hashes and falls back on mismatch or malformed integrity", async () => {
    clearHtmlRenderResourceCache();
    const code = "window.verified = true;";
    const sha384 = await sriHash("SHA-384", code);
    const sha256 = await sriHash("SHA-256", code);
    const fetch = mockFetch({
      "https://cdn.example.com/sri.js": new Response(code),
    });

    const okHtml = `<html><head><script src="https://cdn.example.com/sri.js" integrity="${sha256} ${sha384}"></script></head></html>`;
    const inlined = await inlineHtmlRenderResources(okHtml, { fetch, useCache: false });
    expect(inlined).toBe(`<html><head><script>${code}</script></head></html>`);

    const badHtml =
      '<html><head><script src="https://cdn.example.com/sri.js" integrity="sha384-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"></script></head></html>';
    expect(await inlineHtmlRenderResources(badHtml, { fetch, useCache: false })).toBeNull();

    const malformedHtml =
      '<html><head><script src="https://cdn.example.com/sri.js" integrity="md5-abc"></script></head></html>';
    expect(await inlineHtmlRenderResources(malformedHtml, { fetch, useCache: false })).toBeNull();
  });

  it("inlines remote stylesheets, rewrites relative url(), handles 1-level @import, and strips preconnect", async () => {
    clearHtmlRenderResourceCache();
    const fetch = mockFetch({
      "https://cdn.example.com/styles/main.css?v=1&t=2": new Response(
        [
          '@import "./base.css";',
          '@import url("print.css") print;',
          ".hero { background: url('../img/hero.png'); mask: url(#grad); icon: url(data:image/svg+xml,AA); }",
          ".proto { background: url(//img.example.com/p.png); }",
        ].join("\n"),
      ),
      "https://cdn.example.com/styles/base.css": new Response(
        ".btn { background: url(icons/check.svg); }",
      ),
      "https://cdn.example.com/styles/print.css": new Response("body { color: black; }"),
    });

    const html = injectHtmlRenderBootstrap(
      [
        "<!doctype html><html><head>",
        '<link rel="preconnect" href="https://cdn.example.com">',
        '<link rel="stylesheet" media="screen" href="https://cdn.example.com/styles/main.css?v=1&amp;t=2">',
        "</head><body><p>Hi</p></body></html>",
      ].join(""),
    );

    const result = await inlineHtmlRenderResources(html, {
      fetch,
      useCache: false,
      rejectRemaining: (skeleton) => htmlRenderNeedsOwnUrl(skeleton, { restrictiveCsp: true }),
    });
    expect(result).not.toBeNull();
    expect(result).not.toContain("preconnect");
    expect(result).toContain('<style media="screen">');
    expect(result).toContain('url("https://cdn.example.com/styles/icons/check.svg")');
    expect(result).toContain("@media print {\nbody { color: black; }\n}");
    expect(result).toContain('url("https://cdn.example.com/img/hero.png")');
    expect(result).toContain("url(#grad)");
    expect(result).toContain("url(data:image/svg+xml,AA)");
    expect(result).toContain('url("https://img.example.com/p.png")');
    expect(htmlRenderNeedsOwnUrl(result!, { restrictiveCsp: true })).toBe(false);
  });

  it("falls back when @import is nested more than one level deep", async () => {
    clearHtmlRenderResourceCache();
    const fetch = mockFetch({
      "https://cdn.example.com/a.css": new Response('@import "b.css";'),
      "https://cdn.example.com/b.css": new Response('@import "c.css";'),
      "https://cdn.example.com/c.css": new Response("body { color: red; }"),
    });

    const html =
      '<html><head><link rel="stylesheet" href="https://cdn.example.com/a.css"></head></html>';
    expect(await inlineHtmlRenderResources(html, { fetch, useCache: false })).toBeNull();
  });

  it("inlines @font-face remote URLs as data URIs under cap and keeps the page if a font fails or exceeds cap", async () => {
    clearHtmlRenderResourceCache();
    const fontBytes = new Uint8Array([0x77, 0x4f, 0x46, 0x32]);
    const bigFont = new Uint8Array(64);
    const fetch = mockFetch({
      "https://fonts.example.com/css": new Response(
        [
          "@font-face { font-family: Good; src: url(good.woff2) format('woff2'); }",
          "@font-face { font-family: Big; src: url(big.woff2) format('woff2'); }",
          "@font-face { font-family: Missing; src: url(missing.woff2) format('woff2'); }",
        ].join("\n"),
      ),
      "https://fonts.example.com/good.woff2": new Response(fontBytes, {
        headers: { "content-type": "font/woff2" },
      }),
      "https://fonts.example.com/big.woff2": new Response(bigFont, {
        headers: { "content-type": "font/woff2" },
      }),
    });

    const html =
      '<html><head><link rel="stylesheet" href="https://fonts.example.com/css"></head></html>';
    const result = await inlineHtmlRenderResources(html, {
      fetch,
      useCache: false,
      maxFontResourceBytes: 16,
      maxFontTotalBytes: 32,
    });
    expect(result).not.toBeNull();
    expect(result).toContain(
      `url("data:font/woff2;base64,${Buffer.from(fontBytes).toString("base64")}")`,
    );
    // Oversized and 404 fonts stay as absolute URLs instead of aborting Cite.
    expect(result).toContain('url("https://fonts.example.com/big.woff2")');
    expect(result).toContain('url("https://fonts.example.com/missing.woff2")');
  });

  it("enforces per-resource cap, total cap, and per-fetch timeout", async () => {
    clearHtmlRenderResourceCache();
    const fetch = mockFetch({
      "https://cdn.example.com/large.js": new Response("x".repeat(200)),
      "https://cdn.example.com/part1.js": new Response("a".repeat(80)),
      "https://cdn.example.com/part2.js": new Response("b".repeat(80)),
      "https://cdn.example.com/slow.js": () => new Promise<Response>(() => {}),
    });

    // Per-resource cap
    expect(
      await inlineHtmlRenderResources('<script src="https://cdn.example.com/large.js"></script>', {
        fetch,
        useCache: false,
        maxResourceBytes: 100,
        maxTotalBytes: 500,
      }),
    ).toBeNull();

    // Total cap
    expect(
      await inlineHtmlRenderResources(
        '<script src="https://cdn.example.com/part1.js"></script><script src="https://cdn.example.com/part2.js"></script>',
        { fetch, useCache: false, maxResourceBytes: 100, maxTotalBytes: 120 },
      ),
    ).toBeNull();

    // Timeout
    const slowFetch = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    expect(
      await inlineHtmlRenderResources('<script src="https://cdn.example.com/slow.js"></script>', {
        fetch: slowFetch,
        useCache: false,
        timeoutMs: 20,
      }),
    ).toBeNull();
  });

  it("caches verified resources by URL + integrity and fetches independent resources in parallel", async () => {
    clearHtmlRenderResourceCache();
    const code = "window.cached = 1;";
    const hash = await sriHash("SHA-256", code);
    let inFlight = 0;
    let maxInFlight = 0;
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const fetch = vi.fn(async (input: RequestInfo | URL): Promise<Response> => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      if (url.endsWith("/p1.js")) {
        await firstGate;
      } else if (url.endsWith("/p2.js")) {
        releaseFirst();
      }
      inFlight -= 1;
      return new Response(code);
    });

    const parallelHtml =
      '<script src="https://cdn.example.com/p1.js"></script><script src="https://cdn.example.com/p2.js"></script>';
    expect(await inlineHtmlRenderResources(parallelHtml, { fetch })).not.toBeNull();
    expect(maxInFlight).toBe(2);
    expect(fetch).toHaveBeenCalledTimes(2);

    // Second run hits the cache for both URLs.
    expect(await inlineHtmlRenderResources(parallelHtml, { fetch })).not.toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);

    // Different integrity key misses cache and re-fetches.
    const withIntegrity = `<script src="https://cdn.example.com/p1.js" integrity="${hash}"></script>`;
    expect(await inlineHtmlRenderResources(withIntegrity, { fetch })).not.toBeNull();
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});

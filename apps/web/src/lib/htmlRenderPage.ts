import { htmlRenderNeedsOwnUrl } from "@t3tools/shared/htmlRender";
import { MCP_APP_MAX_HTML_BYTES } from "@t3tools/shared/mcpApp";

import { isElectron } from "~/env";
import { inlineHtmlRenderResources } from "./htmlRenderInline";

let restrictiveCspOverride: boolean | undefined;

export function setHtmlRenderRestrictiveCspForTest(value: boolean | undefined): void {
  restrictiveCspOverride = value;
}

/**
 * Fetches a render's page for the client to add the selection bridge to, or returns null when the
 * page should load from its own URL without one: the fetch failed, the page is larger than the
 * server will buffer an HTML document, or htmlRenderNeedsOwnUrl says so. On desktop, where the
 * Electron CSP blocks remote scripts and styles in srcdoc, remote resources are inlined first.
 */
export async function loadHtmlRenderMarkup(
  url: string,
  options: { readonly signal: AbortSignal },
): Promise<string | null> {
  try {
    // The signed URL is the only credential, and a simple GET needs no preflight.
    const response = await fetch(url.split("#", 1)[0]!, {
      credentials: "omit",
      signal: options.signal,
    });
    const tooLarge = Number(response.headers.get("content-length")) > MCP_APP_MAX_HTML_BYTES;
    if (
      !response.ok ||
      tooLarge ||
      !/^text\/html(?:;|$)/i.test(response.headers.get("content-type") ?? "")
    ) {
      void response.body?.cancel().catch(() => {});
      return null;
    }
    const body = await response.blob();
    if (body.size > MCP_APP_MAX_HTML_BYTES) return null;
    const html = await body.text();
    const restrictiveCsp = restrictiveCspOverride ?? isElectron;
    if (!htmlRenderNeedsOwnUrl(html, { restrictiveCsp })) return html;
    if (!restrictiveCsp) return null;
    return await inlineHtmlRenderResources(html, {
      signal: options.signal,
      rejectRemaining: (skeleton) => htmlRenderNeedsOwnUrl(skeleton, { restrictiveCsp: true }),
    });
  } catch {
    return null;
  }
}

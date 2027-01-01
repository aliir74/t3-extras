import {
  FILE_PREVIEW_SCROLL_SCRIPT,
  HTML_RENDER_ESCAPE_SCRIPT,
  HTML_RENDER_SELECTION_SCRIPT,
  injectHtmlRenderBootstrap,
  readFilePreviewScroll,
  readHtmlRenderSelection,
} from "@t3tools/shared/htmlRender";
import { createAssistantTextSelector } from "@t3tools/shared/assistantCitations";
import { EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useState } from "react";
import { createPortal } from "react-dom";
import { describe, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import "~/index.css";
import { OwnerWindowContext } from "~/lib/ownerWindow";
import { render } from "../../../test/render";

import type { HtmlRenderBridge } from "~/lib/htmlRenderSelection";
import { setHtmlRenderRestrictiveCspForTest } from "~/lib/htmlRenderPage";
import { AssistantSelectionToolbar } from "../chat/AssistantSelectionToolbar";
import { HtmlRenderDialog } from "../chat/HtmlRenderDialog";
import { HtmlRenderFrame } from "../chat/HtmlRenderFrame";
import { BrowserDocumentFrame, HtmlRenderDocument } from "./BrowserDocumentFrame";
import { PreviewPositionKey } from "./previewPosition";

const links = vi.hoisted(() => ({
  openLink: vi.fn(async () => undefined),
  openChangeRequestLink: vi.fn(() => false),
  openIssueLink: vi.fn(() => true),
}));
vi.mock("~/browser/useOpenLink", () => ({ useOpenLink: () => links.openLink }));
vi.mock("~/lib/openPullRequestLink", () => ({
  useOpenChangeRequestLink: () => links.openChangeRequestLink,
}));
vi.mock("~/lib/openIssueLink", () => ({ useOpenIssueLink: () => links.openIssueLink }));
const asset = vi.hoisted(() => ({
  html: "",
  url: null as string | null,
  state: "ready" as "ready" | "pending" | "failed",
}));
vi.mock(import("~/assets/longLivedAssetUrls"), () => ({
  useLongLivedAssetUrl: () =>
    asset.state !== "ready"
      ? ({ _tag: asset.state === "failed" ? "Failure" : "Initial" } as never)
      : {
          _tag: "Success",
          url: asset.url ?? `data:text/html,${encodeURIComponent(asset.html)}`,
          expiresAt: Date.now() + 60 * 60_000,
        },
}));
vi.mock(import("~/assets/openAssetUrl"), () => ({
  useOpenAssetUrlState: () => ({ assetUrl: { _tag: "Loading" }, reconnects: 0 }),
}));
vi.mock(import("~/assets/assetUrls"), () => ({ useAssetUrlRefresh: () => async () => null }));
vi.mock(import("~/state/server"), async (original) => {
  const actual = await original();
  const { Atom } = await import("effect/reactivity");
  const { compileResolvedKeybindingsConfig } = await import("@t3tools/shared/keybindings");
  const keybindings = compileResolvedKeybindingsConfig([
    { key: "mod+shift+]", command: "thread.next" },
    { key: "mod+f", command: "preview.find", when: "previewFocus" },
    { key: "mod+f", command: "chat.find", when: "!previewFocus" },
  ]);
  return { ...actual, primaryServerKeybindingsAtom: Atom.make(keybindings) };
});

const sizeChanged = (height: number) => ({
  jsonrpc: "2.0",
  method: "ui/notifications/size-changed",
  params: { height },
});

describe("HtmlRenderDocument", () => {
  it("focuses the fullscreen document and closes on an unhandled Escape", async () => {
    const reported = vi.fn();
    const listener = new AbortController();
    using _listener = { [Symbol.dispose]: () => listener.abort() };
    window.addEventListener("message", (event) => reported(event.data), {
      signal: listener.signal,
    });
    const html =
      injectHtmlRenderBootstrap(`<!doctype html><html><body><script>
      parent.postMessage("Preview loaded", "*");
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || document.body.dataset.escaped) return;
        event.preventDefault();
        document.body.dataset.escaped = "true";
        parent.postMessage("Preview handled Escape", "*");
      });
    </script></body></html>`) + HTML_RENDER_ESCAPE_SCRIPT;
    const src = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    using _url = { [Symbol.dispose]: () => URL.revokeObjectURL(src) };
    const onClose = vi.fn();
    await using _screen = await render(
      <HtmlRenderDialog
        src={src}
        htmlRender={{ attachmentId: "report", title: "Report", height: 300 }}
        onClose={onClose}
      />,
    );

    const frame = page.getByRole("dialog").getByTitle("Report");
    await vi.waitFor(() => expect(reported).toHaveBeenCalledWith("Preview loaded"));
    await expect.element(frame).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(reported).toHaveBeenCalledWith("Preview handled Escape"));
    expect(onClose).not.toHaveBeenCalled();

    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it("reports the rounded-up height at each frame width and ignores other windows", async () => {
    using pageUrl = (() => {
      const page = injectHtmlRenderBootstrap(
        '<!doctype html><html style="width:250px;height:600.4px"><body></body></html>',
      );
      const url = URL.createObjectURL(new Blob([page], { type: "text/html" }));
      return { url, [Symbol.dispose]: () => URL.revokeObjectURL(url) };
    })();
    const onContentHeight = vi.fn();
    await using screen = await render(
      <HtmlRenderDocument src={pageUrl.url} title="Report" onContentHeight={onContentHeight} />,
    );

    const frame = screen.getByTitle("Report").element() as HTMLIFrameElement;
    await vi.waitFor(() =>
      expect(onContentHeight).toHaveBeenCalledWith(601, { width: frame.clientWidth, height: 601 }),
    );

    const nextWidth = frame.clientWidth + 100;
    frame.style.width = `${nextWidth}px`;
    await vi.waitFor(() =>
      expect(onContentHeight).toHaveBeenCalledWith(601, { width: nextWidth, height: 601 }),
    );

    // Listeners run in registration order, so once this one sees the message the frame's has too.
    const delivered = new Promise<void>((resolve) =>
      window.addEventListener("message", () => resolve(), { once: true }),
    );
    window.postMessage(sizeChanged(999), "*");
    await delivered;
    expect(onContentHeight).toHaveBeenCalledTimes(2);
  });

  it("opens a clicked issue link beside the thread, as chat Markdown does", async () => {
    const issueUrl = "https://github.com/pingdotgg/t3code/issues/41939";
    const html = injectHtmlRenderBootstrap(
      `<!doctype html><html><body><a href="${issueUrl}">Issue #41939</a></body></html>`,
    );
    const src = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    using _url = { [Symbol.dispose]: () => URL.revokeObjectURL(src) };
    const threadRef = scopeThreadRef(EnvironmentId.make("local"), ThreadId.make("thread"));
    await using screen = await render(
      <HtmlRenderDocument src={src} title="Links" threadRef={threadRef} />,
    );

    await page.frameLocator(screen.getByTitle("Links")).getByRole("link").click();

    // The frame tries the pull request handler first, then settles the click in the same call.
    await vi.waitFor(() => expect(links.openChangeRequestLink).toHaveBeenCalled());
    expect(links.openLink).not.toHaveBeenCalled();
    expect(links.openIssueLink).toHaveBeenCalledWith(
      expect.anything(),
      issueUrl,
      threadRef.environmentId,
    );
  });

  it("cancels a clicked thread link so the frame does not navigate away from the report", async () => {
    const html = injectHtmlRenderBootstrap(`<!doctype html><html><body>
      <a href="t3-thread://v2/environment/thread">Open owner</a>
      <script>
        document.addEventListener("click", (event) => {
          parent.postMessage({ linkClick: true, cancelled: event.defaultPrevented }, "*");
        });
      </script>
    </body></html>`);
    const src = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    using _url = { [Symbol.dispose]: () => URL.revokeObjectURL(src) };
    const reported = vi.fn();
    const listener = new AbortController();
    using _listener = { [Symbol.dispose]: () => listener.abort() };
    window.addEventListener(
      "message",
      (event) => {
        if (event.data?.linkClick) reported(event.data.cancelled);
      },
      { signal: listener.signal },
    );
    await using screen = await render(<HtmlRenderDocument src={src} title="Report" />);

    await page.frameLocator(screen.getByTitle("Report")).getByRole("link").click();

    await vi.waitFor(() => expect(reported).toHaveBeenCalled());
    expect(reported).toHaveBeenCalledWith(true);
  });

  it("forwards Ctrl+Shift+] typed as } on a Japanese keyboard", async () => {
    using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
    const html = injectHtmlRenderBootstrap(`<!doctype html><html><body><p>Loading</p><script>
      addEventListener("message", (event) => {
        if (event.data?.params?.shortcuts) document.querySelector("p").textContent = "Ready";
      });
    </script></body></html>`);
    const src = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    using _url = { [Symbol.dispose]: () => URL.revokeObjectURL(src) };
    const forwarded = vi.fn();
    await using screen = await render(<HtmlRenderDocument src={src} title="Keys" />);
    const frame = screen.getByTitle("Keys");
    (frame.element() as HTMLIFrameElement).addEventListener("keydown", (event) =>
      forwarded(event.key),
    );

    await page.frameLocator(frame).getByText("Ready").click();
    // JIS types "}" on the Backslash key with Shift; ctrl (2) + shift (8).
    for (const type of ["rawKeyDown", "keyUp"] as const) {
      await cdp().send("Input.dispatchKeyEvent", {
        type,
        modifiers: 10,
        key: "}",
        code: "Backslash",
        windowsVirtualKeyCode: 221,
      });
    }

    await vi.waitFor(() => expect(forwarded).toHaveBeenCalledWith("}"));
  });

  it("forwards Ctrl+F from a focused HTML render inside a thread pop-out", async () => {
    using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
    const html = injectHtmlRenderBootstrap(`<!doctype html><html><body><p>Ready</p><script>
      addEventListener("message", (event) => {
        if (event.data?.params?.shortcuts) parent.postMessage("shortcuts-received", "*");
      });
    </script></body></html>`);
    const src = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    using _url = { [Symbol.dispose]: () => URL.revokeObjectURL(src) };
    const popout = document.createElement("iframe");
    popout.title = "Pop-out";
    popout.style.cssText = "width: 400px; height: 300px; border: 0;";
    document.body.append(popout);
    using _popout = { [Symbol.dispose]: () => popout.remove() };
    const popoutWindow = popout.contentWindow;
    if (popoutWindow === null) throw new Error("expected pop-out iframe window");
    const receivedShortcuts = vi.fn();
    const onPopoutMessage = (event: MessageEvent) => {
      if (event.data === "shortcuts-received") receivedShortcuts();
    };
    popoutWindow.addEventListener("message", onPopoutMessage);
    using _listener = {
      [Symbol.dispose]: () => popoutWindow.removeEventListener("message", onPopoutMessage),
    };
    const forwarded = vi.fn();
    await using _screen = await render(
      createPortal(
        <OwnerWindowContext value={popoutWindow}>
          <HtmlRenderDocument src={src} title="Pop-out keys" />
        </OwnerWindowContext>,
        popoutWindow.document.body,
      ),
    );
    const renderFrame = popoutWindow.document.querySelector<HTMLIFrameElement>(
      'iframe[title="Pop-out keys"]',
    );
    if (renderFrame === null) throw new Error("expected HTML render iframe");
    renderFrame.addEventListener("keydown", (event) => forwarded(event.key));

    await vi.waitFor(() => expect(receivedShortcuts).toHaveBeenCalled());
    const outer = window.frameElement?.getBoundingClientRect() ?? { left: 0, top: 0 };
    const popoutBox = popout.getBoundingClientRect();
    const renderBox = renderFrame.getBoundingClientRect();
    const clickX = outer.left + popoutBox.left + renderBox.left + 20;
    const clickY = outer.top + popoutBox.top + renderBox.top + 20;
    for (const type of ["mousePressed", "mouseReleased"] as const) {
      await cdp().send("Input.dispatchMouseEvent", {
        type,
        x: clickX,
        y: clickY,
        button: "left",
        buttons: type === "mouseReleased" ? 0 : 1,
        clickCount: 1,
      });
    }
    await vi.waitFor(() => expect(popoutWindow.document.activeElement).toBe(renderFrame));
    // Ctrl (2); as by default, mod+f is bound to both chat.find and preview.find.
    for (const type of ["rawKeyDown", "keyUp"] as const) {
      await cdp().send("Input.dispatchKeyEvent", {
        type,
        modifiers: 2,
        key: "f",
        code: "KeyF",
        windowsVirtualKeyCode: 70,
      });
    }

    await vi.waitFor(() => expect(forwarded).toHaveBeenCalledWith("f"));
  });

  it("opens the visible image beneath opacity-zero stacked images", async () => {
    const swatch = (color: string) =>
      `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="${color}"/></svg>`)}`;
    const html = injectHtmlRenderBootstrap(`<!doctype html><html><head><style>
      .stage { position: relative; width: 80px; height: 80px; }
      .stage > img, .stage > div { position: absolute; inset: 0; width: 80px; height: 80px; }
      .slide { opacity: 0; }
      .slide.on { opacity: 1; }
      .slide img { width: 80px; height: 80px; }
    </style></head><body>
      <div id="wrapped" class="stage">
        <div class="slide on"><img alt="Riviera" src="${swatch("#1b7a8c")}"></div>
        <div class="slide"><img alt="Hidden" src="${swatch("#333333")}"></div>
      </div>
      <div id="mutating" class="stage">
        <img alt="Underneath" src="${swatch("#2d6a4f")}">
        <img id="fader" alt="Top" src="${swatch("#d97706")}">
      </div>
      <script>
        document.getElementById("fader").addEventListener("click", (event) => {
          event.currentTarget.style.opacity = "0";
        });
      </script>
    </body></html>`);
    const src = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    using _url = { [Symbol.dispose]: () => URL.revokeObjectURL(src) };
    await using screen = await render(
      <HtmlRenderDocument src={src} title="Gallery" className="h-72 w-60" />,
    );

    const frame = page.frameLocator(screen.getByTitle("Gallery"));
    await frame.getByAltText("Hidden").click();
    await expect
      .element(page.getByRole("dialog").getByRole("img", { name: "Riviera" }))
      .toBeVisible();
    await page.getByRole("button", { name: "Close image preview" }).click();
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();

    await frame.getByAltText("Top").click();
    await expect.element(page.getByRole("dialog").getByRole("img", { name: "Top" })).toBeVisible();
  });

  it("leaves images the page zooms in place to the page", async () => {
    const swatch = (color: string) =>
      `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="${color}"/></svg>`)}`;
    const html = injectHtmlRenderBootstrap(`<!doctype html><html><head><style>
      img { display: block; width: 40px; height: 40px; }
      #eased { transition: transform 1s 200ms; }
      #eased.zoomed { transform: scale(2); }
      #faded { transition: filter 1s; }
      #faded.selected { filter: brightness(0.5); }
    </style></head><body>
      <img id="resized" alt="Resized" src="${swatch("#1b7a8c")}">
      <img id="eased" alt="Eased" src="${swatch("#d97706")}">
      <img id="faded" alt="Faded" src="${swatch("#2d6a4f")}">
      <script>
        document.getElementById("resized").addEventListener("click", (event) => {
          event.currentTarget.style.width = "80px";
          parent.postMessage("zoomed resized", "*");
        });
        document.getElementById("eased").addEventListener("click", (event) => {
          event.currentTarget.classList.add("zoomed");
          parent.postMessage("zoomed eased", "*");
        });
        document.getElementById("faded").addEventListener("click", (event) => {
          event.currentTarget.classList.add("selected");
        });
      </script>
    </body></html>`);
    const src = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    using _url = { [Symbol.dispose]: () => URL.revokeObjectURL(src) };
    const reported = vi.fn();
    const listener = new AbortController();
    using _listener = { [Symbol.dispose]: () => listener.abort() };
    window.addEventListener("message", (event) => reported(event.data), {
      signal: listener.signal,
    });
    await using screen = await render(
      <HtmlRenderDocument src={src} title="Zoom" className="h-72 w-60" />,
    );

    const frame = page.frameLocator(screen.getByTitle("Zoom"));
    await frame.getByAltText("Resized").click();
    await vi.waitFor(() => expect(reported).toHaveBeenCalledWith("zoomed resized"));
    await frame.getByAltText("Eased").click();
    await vi.waitFor(() => expect(reported).toHaveBeenCalledWith("zoomed eased"));
    await frame.getByAltText("Faded").click();
    await expect
      .element(page.getByRole("dialog").getByRole("img", { name: "Faded" }))
      .toBeVisible();
  });
});

// Repeated whitespace, a <br>, an excluded control and nested blocks: the page must walk its text
// exactly as the chat's selection capture does, or saved offsets point at the wrong words.
const selectionPage =
  injectHtmlRenderBootstrap(`<!doctype html><html><body><h1 id="title">Quarterly   report</h1><p>First line<br>second <b>bold</b> line</p><button>Ignore me</button><ul><li>Alpha</li><li id="last">Beta  gamma</li></ul><script>
  addEventListener("message", (event) => {
    if (event.data?.type === "select") {
      const range = document.createRange();
      range.setStart(document.getElementById("title").firstChild, 12);
      range.setEnd(document.getElementById("last").firstChild, 4);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    } else if (event.data?.type === "edit") {
      document.getElementById("title").textContent = "Annual summary";
      parent.postMessage("Page edited", "*");
    }
  });
  parent.postMessage("Selection page loaded", "*");
</script></body></html>`) + HTML_RENDER_SELECTION_SCRIPT;
const selectionPageText = "Quarterly   report\nFirst line\nsecond bold line\nAlpha\nBeta  gamma";

// Text the DOM holds but the reader cannot see: a closed tab, a closed <details> body, and
// visibility or opacity hiding. A select-all takes in all of it, as Cmd+A would.
const hiddenTextPage =
  injectHtmlRenderBootstrap(`<!doctype html><html><body><p>Visible start</p><div style="display:none">Hidden tab</div><details><summary>Summary</summary>Closed body</details><p>Before<span style="visibility:hidden">Invisible<b style="visibility:visible">Shown</b></span><span style="opacity:0">Faded</span> after</p><div style="display:contents"><p>Visible end</p></div><script>
  addEventListener("message", (event) => {
    if (event.data?.type !== "select-all") return;
    const range = document.createRange();
    range.selectNodeContents(document.body);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  });
  parent.postMessage("Hidden text page loaded", "*");
</script></body></html>`) + HTML_RENDER_SELECTION_SCRIPT;
const hiddenTextPageText = "Visible start\nSummary\nBeforeShown after\nVisible end";

describe("HtmlRenderDocument selection bridge", () => {
  it("reports a focused reader's selection with the chat's offsets, clears it and paints quotes", async () => {
    const reported = vi.fn();
    const listener = new AbortController();
    using _listener = { [Symbol.dispose]: () => listener.abort() };
    window.addEventListener("message", (event) => reported(event.data), {
      signal: listener.signal,
    });
    const src = URL.createObjectURL(new Blob([selectionPage], { type: "text/html" }));
    using _url = { [Symbol.dispose]: () => URL.revokeObjectURL(src) };
    const onSelection = vi.fn();
    const bridgeRef: { current: HtmlRenderBridge | null } = { current: null };
    await using screen = await render(
      <>
        <button type="button">Outside</button>
        <HtmlRenderDocument
          src={src}
          title="Selection"
          onSelection={onSelection}
          bridgeRef={bridgeRef}
          className="block h-80 w-160"
        />
      </>,
    );
    const frame = screen.getByTitle("Selection").element() as HTMLIFrameElement;
    await vi.waitFor(() => expect(reported).toHaveBeenCalledWith("Selection page loaded"));
    const expected = createAssistantTextSelector(
      selectionPageText,
      selectionPageText.indexOf("report"),
      selectionPageText.indexOf("Beta") + 4,
    );
    const nonNull = () => onSelection.mock.calls.filter(([selection]) => selection !== null);

    // Unfocused, a page's report is ignored, as is one posted by another window.
    const ignoredReports = () =>
      new Promise<void>((resolve) => {
        const seen = (event: MessageEvent) => {
          if (readHtmlRenderSelection(event.data) === undefined) return;
          window.removeEventListener("message", seen);
          resolve();
        };
        window.addEventListener("message", seen);
      });
    let delivered = ignoredReports();
    frame.contentWindow?.postMessage({ type: "select" }, "*");
    await delivered;
    delivered = ignoredReports();
    window.postMessage(
      {
        jsonrpc: "2.0",
        method: "t3/notifications/selection-changed",
        params: {
          selection: {
            ...expected,
            rects: [{ left: 0, top: 0, right: 10, bottom: 10 }],
            anchorLeft: 0,
          },
        },
      },
      "*",
    );
    await delivered;
    expect(nonNull()).toEqual([]);

    await page.frameLocator(screen.getByTitle("Selection")).getByText("Alpha").click();
    await expect.element(screen.getByTitle("Selection")).toHaveFocus();
    frame.contentWindow?.postMessage({ type: "select" }, "*");
    await vi.waitFor(() => expect(nonNull().length).toBeGreaterThan(0));

    // Select the same range again to check that every report describes the same quote.
    const count = nonNull().length;
    frame.contentWindow?.postMessage({ type: "select" }, "*");
    await vi.waitFor(() => expect(nonNull().length).toBeGreaterThan(count));
    expect(onSelection).toHaveBeenLastCalledWith(expect.objectContaining(expected!));
    bridgeRef.current?.clearSelection();
    await vi.waitFor(() => expect(onSelection).toHaveBeenLastCalledWith(null));
    for (const [selection] of nonNull()) {
      expect(selection).toMatchObject(expected!);
      expect(selection.rects.length).toBeGreaterThan(1);
    }

    await expect(bridgeRef.current?.highlight(expected!)).resolves.toEqual({
      found: true,
      rect: expect.objectContaining({ top: expect.any(Number), bottom: expect.any(Number) }),
    });
    frame.contentWindow?.postMessage({ type: "edit" }, "*");
    await vi.waitFor(() => expect(reported).toHaveBeenCalledWith("Page edited"));
    await expect(bridgeRef.current?.highlight(expected!)).resolves.toEqual({ found: false });
  });

  it("scrolls a quote in the page's own scroll box into view before measuring it", async () => {
    const reported = vi.fn();
    const listener = new AbortController();
    using _listener = { [Symbol.dispose]: () => listener.abort() };
    window.addEventListener("message", (event) => reported(event.data), {
      signal: listener.signal,
    });
    const html =
      injectHtmlRenderBootstrap(
        `<!doctype html><html><body style="margin:0"><div id="panel" style="height:100px;overflow:auto"><div style="height:600px"></div><p>Deep quote</p></div><pre style="max-height:100px;overflow:auto;margin:0">${Array.from({ length: 150 }, (_, line) => `Code line ${line}`).join("\n")}</pre><script>parent.postMessage("Panel page loaded", "*");</script></body></html>`,
      ) + HTML_RENDER_SELECTION_SCRIPT;
    const src = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    using _url = { [Symbol.dispose]: () => URL.revokeObjectURL(src) };
    const bridgeRef: { current: HtmlRenderBridge | null } = { current: null };
    const scroller = document.createElement("div");
    scroller.style.cssText = "height: 200px; overflow: auto; width: 640px;";
    await using _screen = await render(
      <>
        <div style={{ height: 400 }} />
        <HtmlRenderDocument
          src={src}
          title="Panel"
          bridgeRef={bridgeRef}
          containScroll
          className="block h-80 w-160"
        />
        <div style={{ height: 400 }} />
      </>,
      { container: scroller },
    );
    await vi.waitFor(() => expect(reported).toHaveBeenCalledWith("Panel page loaded"));
    scroller.scrollTop = 300;
    const selector = createAssistantTextSelector("Deep quote", 0, 10)!;
    const result = await bridgeRef.current?.highlight(selector);
    expect(result).toMatchObject({ found: true });
    // Unscrolled, the quote would sit 600px down, under the panel's overflow.
    expect(result!.rect!.top).toBeGreaterThanOrEqual(0);
    expect(result!.rect!.bottom).toBeLessThanOrEqual(120);
    // The scroll box can be the quote's own parent, as in a code block; the quote still shows.
    const code = await bridgeRef.current?.highlight(
      createAssistantTextSelector("Code line 140", 0, 13)!,
    );
    expect(code).toMatchObject({ found: true });
    expect(code!.rect!.top).toBeGreaterThanOrEqual(100);
    expect(code!.rect!.bottom).toBeLessThanOrEqual(220);
    // Inline frames scroll only inside themselves.
    expect(scroller.scrollTop).toBe(300);
  });

  it("quotes only the text the reader can see", async () => {
    const reported = vi.fn();
    const listener = new AbortController();
    using _listener = { [Symbol.dispose]: () => listener.abort() };
    window.addEventListener("message", (event) => reported(event.data), {
      signal: listener.signal,
    });
    const src = URL.createObjectURL(new Blob([hiddenTextPage], { type: "text/html" }));
    using _url = { [Symbol.dispose]: () => URL.revokeObjectURL(src) };
    const onSelection = vi.fn();
    const bridgeRef: { current: HtmlRenderBridge | null } = { current: null };
    await using screen = await render(
      <HtmlRenderDocument
        src={src}
        title="Hidden"
        onSelection={onSelection}
        bridgeRef={bridgeRef}
        className="block h-80 w-160"
      />,
    );
    const frame = screen.getByTitle("Hidden").element() as HTMLIFrameElement;
    await vi.waitFor(() => expect(reported).toHaveBeenCalledWith("Hidden text page loaded"));
    await page.frameLocator(screen.getByTitle("Hidden")).getByText("Visible start").click();
    frame.contentWindow?.postMessage({ type: "select-all" }, "*");
    await vi.waitFor(() =>
      expect(onSelection).toHaveBeenLastCalledWith(expect.objectContaining({ start: 0 })),
    );
    const expected = createAssistantTextSelector(hiddenTextPageText, 0, hiddenTextPageText.length);
    const [selection] = onSelection.mock.lastCall!;
    expect(selection).toMatchObject(expected!);
    // The walk that quotes is the walk that finds, so the quote still paints.
    await expect(bridgeRef.current?.highlight(expected!)).resolves.toMatchObject({ found: true });
  });
});

const citablePage =
  injectHtmlRenderBootstrap(`<!doctype html><html><body><h1>Report</h1><p id="quote">Revenue grew in the third quarter.</p><p>Closing line.</p><script>
  addEventListener("message", (event) => {
    if (event.data?.type !== "select") return;
    const text = document.getElementById("quote").firstChild;
    const range = document.createRange();
    range.setStart(text, text.data.indexOf("grew"));
    range.setEnd(text, text.data.indexOf(" quarter"));
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    parent.postMessage({ type: "selected", top: range.getBoundingClientRect().top }, "*");
  });
</script></body></html>`);
const citablePageText = "Report\nRevenue grew in the third quarter.\nClosing line.";
// What a stock server passes the model as the citation's comment.
const REPORT_SOURCE =
  'Quoted from the HTML page "Report" that the assistant published with html_render.';

function CitableRender(props: {
  onCite: (...args: unknown[]) => boolean;
  /** Adds a chat reply and the chat's own selection toolbar beside the page. */
  onCiteReply?: (...args: unknown[]) => boolean;
}) {
  const threadRef = scopeThreadRef(EnvironmentId.make("local"), ThreadId.make("thread"));
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  return (
    <div
      ref={setViewport}
      data-assistant-citation-viewport=""
      style={{ height: 600, overflow: "auto", width: 760 }}
    >
      {props.onCiteReply ? (
        <>
          <div data-assistant-citation-source="reply-1">
            <p>A reply in the chat.</p>
          </div>
          <AssistantSelectionToolbar
            isWorking={false}
            viewport={viewport}
            threadRef={threadRef}
            onCite={props.onCiteReply}
          />
        </>
      ) : null}
      <div data-assistant-citation-source="item-1" style={{ marginTop: 120 }}>
        <HtmlRenderFrame
          environmentId={threadRef.environmentId}
          htmlRender={{ attachmentId: "render-1", title: "Report", height: 240 }}
          threadRef={threadRef}
          cite={{
            citationSource: { threadRef, messageId: MessageId.make("item-1"), title: "Report" },
            onCite: props.onCite,
          }}
        />
      </div>
    </div>
  );
}

describe("HtmlRenderFrame citations", () => {
  it("answers reveals, and offers no cite, when the page cannot load", async () => {
    asset.state = "pending";
    using _restore = { [Symbol.dispose]: () => void (asset.state = "ready") };
    const threadRef = scopeThreadRef(EnvironmentId.make("local"), ThreadId.make("thread"));
    const bridgeRef: { current: HtmlRenderBridge | null } = { current: null };
    const frame = () => (
      <HtmlRenderFrame
        environmentId={threadRef.environmentId}
        htmlRender={{ attachmentId: "render-failed", title: "Report", height: 240 }}
        threadRef={threadRef}
        bridgeRef={bridgeRef}
      />
    );
    await using screen = await render(frame());
    const selector = createAssistantTextSelector("Unable to load Report", 0, 6)!;
    // A reveal made while the URL is pending waits for the page, then settles once it fails.
    const queued = bridgeRef.current!.highlight(selector);
    asset.state = "failed";
    await screen.rerender(frame());
    await expect(queued).resolves.toEqual({ found: false, unavailable: true });
    const failure = screen.getByText("Unable to load Report");
    await expect.element(failure).toBeVisible();
    expect(getComputedStyle(failure.element()).userSelect).toBe("none");
    await expect(bridgeRef.current?.highlight(selector)).resolves.toEqual({
      found: false,
      unavailable: true,
    });
  });

  const expected = createAssistantTextSelector(
    citablePageText,
    citablePageText.indexOf("grew"),
    citablePageText.indexOf(" quarter"),
  );

  it("cites a selection in the inline page with the render's title and item id", async () => {
    asset.html = citablePage;
    const onCite = vi.fn(() => true);
    await using screen = await render(<CitableRender onCite={onCite} />);
    const frameLocator = page.frameLocator(screen.getByTitle("Report"));
    await frameLocator.getByText("Closing line.").click();
    const frame = screen.getByTitle("Report").element() as HTMLIFrameElement;
    frame.contentWindow?.postMessage({ type: "select" }, "*");

    const toolbar = page.getByRole("toolbar", { name: "Selection actions" });
    await expect.element(toolbar).toBeVisible();
    const frameRect = frame.getBoundingClientRect();
    const toolbarRect = toolbar.element().getBoundingClientRect();
    expect(toolbarRect.left).toBeGreaterThanOrEqual(frameRect.left);
    expect(toolbarRect.left).toBeLessThan(frameRect.right);

    await toolbar.getByRole("button", { name: "Cite selection in composer" }).click();
    expect(onCite).toHaveBeenCalledWith(
      {
        version: 1,
        environmentId: "local",
        threadId: "thread",
        messageId: "item-1",
        ...expected,
        comment: REPORT_SOURCE,
      },
      expect.objectContaining({ kind: "html-render", frame }),
    );
    await expect.element(toolbar).not.toBeInTheDocument();
  });

  it("keeps one selection toolbar on screen between the chat and the page", async () => {
    asset.html = citablePage;
    const onCiteReply = vi.fn(() => true);
    await using screen = await render(
      <CitableRender onCite={vi.fn(() => true)} onCiteReply={onCiteReply} />,
    );
    const toolbars = page.getByRole("toolbar", { name: "Selection actions" });
    const reply = screen.getByText("A reply in the chat.");

    await userEvent.tripleClick(reply);
    await vi.waitFor(() => expect(toolbars.elements()).toHaveLength(1));
    // The page's selection takes over from the chat's.
    await page.frameLocator(screen.getByTitle("Report")).getByText("Closing line.").click();
    (screen.getByTitle("Report").element() as HTMLIFrameElement).contentWindow?.postMessage(
      { type: "select" },
      "*",
    );
    const frame = screen.getByTitle("Report").element().getBoundingClientRect();
    await vi.waitFor(() => {
      expect(toolbars.elements()).toHaveLength(1);
      expect(toolbars.element().getBoundingClientRect().top).toBeGreaterThan(frame.top);
    });

    // Any new selection in the chat, even one made while the page keeps focus, hides the page's.
    const range = document.createRange();
    range.selectNodeContents(reply.element());
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(range);
    await vi.waitFor(() =>
      expect(
        toolbars.elements().filter((toolbar) => toolbar.getBoundingClientRect().top > frame.top),
      ).toEqual([]),
    );
    await userEvent.tripleClick(reply);
    await vi.waitFor(() => {
      expect(toolbars.elements()).toHaveLength(1);
      expect(toolbars.element().getBoundingClientRect().top).toBeLessThan(frame.top);
    });
    await toolbars.getByRole("button", { name: "Cite selection in composer" }).click();
    expect(onCiteReply).toHaveBeenCalledWith(
      expect.objectContaining({ messageId: "reply-1", text: "A reply in the chat." }),
      expect.anything(),
    );
  });

  it("cites from the zoomed full-screen page inside its card and closes it", async () => {
    asset.html = citablePage;
    const onCite = vi.fn(() => true);
    await using screen = await render(<CitableRender onCite={onCite} />);
    await screen.getByRole("button", { name: "Open full screen" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Zoom in" }).click();
    await dialog.getByRole("button", { name: "Zoom in" }).click();
    await expect
      .element(dialog.getByRole("button", { name: "Reset zoom" }))
      .toHaveTextContent("150%");
    const dialogFrame = dialog.getByTitle("Report");
    // Playwright's in-frame locators do not follow CSS zoom, so press the frame from the host.
    await dialogFrame.click();
    await expect.element(dialogFrame).toHaveFocus();
    const selected = new Promise<number>((resolve) => {
      const listener = (event: MessageEvent) => {
        if (event.data?.type !== "selected") return;
        window.removeEventListener("message", listener);
        resolve(event.data.top);
      };
      window.addEventListener("message", listener);
    });
    (dialogFrame.element() as HTMLIFrameElement).contentWindow?.postMessage(
      { type: "select" },
      "*",
    );
    const quoteTop = await selected;

    const toolbar = dialog.getByRole("toolbar", { name: "Selection actions" });
    await expect.element(toolbar).toBeVisible();
    const card = dialogFrame.element().closest(".overflow-y-auto")!.getBoundingClientRect();
    const toolbarRect = toolbar.element().getBoundingClientRect();
    expect(toolbarRect.left).toBeGreaterThanOrEqual(card.left);
    expect(toolbarRect.right).toBeLessThanOrEqual(card.right);
    expect(toolbarRect.top).toBeGreaterThanOrEqual(card.top);
    expect(toolbarRect.bottom).toBeLessThanOrEqual(card.bottom);
    // The toolbar sits just above the quote as drawn at 150%, not where the page laid it out.
    const quoteOnScreen = dialogFrame.element().getBoundingClientRect().top + quoteTop * 1.5;
    expect(Math.abs(toolbarRect.bottom - (quoteOnScreen - 6))).toBeLessThan(2);

    await toolbar.getByRole("button", { name: "Cite selection in composer" }).click();
    expect(onCite).toHaveBeenCalledWith(
      expect.objectContaining({ ...expected, comment: REPORT_SOURCE }),
      expect.objectContaining({ kind: "html-render" }),
    );
    await expect.element(dialog).not.toBeInTheDocument();
  });
});

const scrollIntoViewPage = injectHtmlRenderBootstrap(`<!doctype html><html><head><style>
  .fill { height: 1400px; }
  .panel { height: 200px; overflow: auto; }
  .card { height: 100px; overflow: hidden; }
  .gap { height: 600px; }
  .card .gap { height: 300px; }
</style></head><body>
  <nav id="top">Index</nav>
  <div class="fill"></div>
  <div class="panel" id="panel"><div class="gap"></div>
    <div class="card" id="card"><div class="gap"></div><p id="deep">Deep</p></div>
  </div>
<script>
  addEventListener("message", function(event) {
    if (event.data?.type !== "scroll-into-view") return;
    document.getElementById(event.data.id).scrollIntoView({ block: "nearest" });
    parent.postMessage({
      type: "scrolled",
      id: event.data.id,
      card: document.getElementById("card").scrollTop,
      panel: document.getElementById("panel").scrollTop,
      page: document.scrollingElement.scrollTop,
    }, "*");
  });
</script></body></html>`);

// Inline chat frames are fitted and contained; the expanded view keeps native scrolling, since
// its dialog scroller is how the page's own navigation reaches a section.
it.each([{ name: "a fitted inline frame", containScroll: true, fitted: true }])(
  "scrolls only what it should when a page script scrolls into view in $name",
  async (frameCase) => {
    const src = URL.createObjectURL(new Blob([scrollIntoViewPage], { type: "text/html" }));
    using _url = { [Symbol.dispose]: () => URL.revokeObjectURL(src) };
    const scroller = document.createElement("div");
    scroller.style.cssText = "height: 400px; overflow: auto; width: 728px;";
    const scrolled = vi.fn();
    const messages = new AbortController();
    using _messages = { [Symbol.dispose]: () => messages.abort() };
    window.addEventListener(
      "message",
      (event) => {
        if (event.data?.type === "scrolled") scrolled(event.data);
      },
      { signal: messages.signal },
    );
    const contentHeight = vi.fn((height: number) => {
      if (frameCase.fitted) scroller.style.setProperty("--content-height", `${height}px`);
    });
    await using screen = await render(
      <>
        <style>{`iframe[title="Index"] {
        display: block; width: 100%; height: var(--content-height, 300px); border: 0;
      }`}</style>
        <div style={{ height: 600 }} />
        <HtmlRenderDocument
          src={src}
          title="Index"
          containScroll={frameCase.containScroll}
          onContentHeight={contentHeight}
        />
        <div style={{ height: 100 }} />
      </>,
      { container: scroller },
    );

    const frame = screen.getByTitle("Index").element() as HTMLIFrameElement;
    await vi.waitFor(() => expect(contentHeight).toHaveBeenCalled());
    if (frameCase.fitted) {
      await vi.waitFor(() => expect(frame.getBoundingClientRect().height).toBeGreaterThan(1400));
    }
    scroller.scrollTop = scroller.scrollHeight;
    const scrollTop = scroller.scrollTop;

    frame.contentWindow?.postMessage({ type: "scroll-into-view", id: "deep" }, "*");
    await vi.waitFor(() =>
      expect(scrolled).toHaveBeenCalledWith(expect.objectContaining({ id: "deep" })),
    );
    const deep = scrolled.mock.lastCall?.[0];
    // Every scroller inside the page moves, as the browser would: the clipped card, its panel,
    // and in a capped frame the page itself.
    expect(deep.card).toBeGreaterThan(0);
    expect(deep.panel).toBeGreaterThan(0);
    if (!frameCase.fitted) expect(deep.page).toBeGreaterThan(0);
    expect(scroller.scrollTop).toBe(scrollTop);

    frame.contentWindow?.postMessage({ type: "scroll-into-view", id: "top" }, "*");
    await vi.waitFor(() =>
      expect(scrolled).toHaveBeenCalledWith(expect.objectContaining({ id: "top" })),
    );
    if (frameCase.containScroll) expect(scroller.scrollTop).toBe(scrollTop);
    else expect(scroller.scrollTop).toBeLessThan(scrollTop);
  },
);

describe("BrowserDocumentFrame", () => {
  it("opens the next revision where the reader left the page", async () => {
    // The first page scrolls itself, as a reader would; the second is served without scrolling.
    const tall = '<div style="height:5000px">report</div>';
    using pages = (() => {
      const urls = [
        `${tall}<script>addEventListener("load",()=>scrollTo(0,1200))</script>`,
        tall,
      ].map((body) =>
        URL.createObjectURL(new Blob([body + FILE_PREVIEW_SCROLL_SCRIPT], { type: "text/html" })),
      );
      return { urls, [Symbol.dispose]: () => urls.forEach((url) => URL.revokeObjectURL(url)) };
    })();
    const [first, second] = pages.urls as [string, string];
    const reports: Array<{ source: MessageEventSource | null; y: number }> = [];
    const onMessage = (event: MessageEvent) => {
      const scroll = readFilePreviewScroll(event.data);
      if (scroll !== undefined) reports.push({ source: event.source, y: scroll.y });
    };
    window.addEventListener("message", onMessage);
    using _listener = { [Symbol.dispose]: () => window.removeEventListener("message", onMessage) };
    const frame = (revision: string, src: string) => (
      <div className="flex h-75 w-100 flex-col">
        <BrowserDocumentFrame
          src={src}
          title="Report"
          pdf={false}
          documentKey={`report:${revision}`}
          documentId="report"
        />
      </div>
    );
    await using screen = await render(frame("1", first));
    const iframes = () => Array.from(screen.container.querySelectorAll("iframe"));
    await vi.waitFor(() => expect(reports.map((report) => report.y)).toContain(1200));

    await screen.rerender(frame("2", second));
    await vi.waitFor(() => expect(iframes().map((element) => element.src)).toEqual([second]));
    const shown = iframes()[0]!.contentWindow;
    expect(
      reports.filter((report) => report.source === shown).map((report) => report.y),
      "the next revision was uncovered before it took the reader's position",
    ).toContain(1200);
  });

  it("reopens a page where the reader left it after switching threads", async () => {
    const tall = '<div style="height:5000px">report</div>';
    using pages = (() => {
      const urls = [
        `${tall}<script>addEventListener("load",()=>scrollTo(0,1200))</script>`,
        tall,
        tall,
      ].map((body) =>
        URL.createObjectURL(new Blob([body + FILE_PREVIEW_SCROLL_SCRIPT], { type: "text/html" })),
      );
      return { urls, [Symbol.dispose]: () => urls.forEach((url) => URL.revokeObjectURL(url)) };
    })();
    const [first, second, other] = pages.urls as [string, string, string];
    const reports: Array<{ source: MessageEventSource | null; y: number }> = [];
    const onMessage = (event: MessageEvent) => {
      const scroll = readFilePreviewScroll(event.data);
      if (scroll !== undefined) reports.push({ source: event.source, y: scroll.y });
    };
    window.addEventListener("message", onMessage);
    using _listener = { [Symbol.dispose]: () => window.removeEventListener("message", onMessage) };
    // Each visit mints a new URL, so only the preview's position key identifies the file.
    const frame = (positionKey: string, src: string) => (
      <PreviewPositionKey key={src} value={positionKey}>
        <div className="flex h-75 w-100 flex-col">
          <BrowserDocumentFrame
            src={src}
            title="Report"
            pdf={false}
            documentKey={`${src}:1`}
            documentId={src}
          />
        </div>
      </PreviewPositionKey>
    );
    await using screen = await render(frame("thread-a:report.html", first));
    await vi.waitFor(() => expect(reports.map((report) => report.y)).toContain(1200));

    await screen.rerender(frame("thread-b:report.html", other));
    const iframe = () => screen.container.querySelector("iframe")!;
    await vi.waitFor(() => expect(iframe().src).toBe(other));
    await screen.rerender(frame("thread-a:report.html", second));
    await vi.waitFor(() => expect(iframe().src).toBe(second));
    const shown = iframe().contentWindow;
    await vi.waitFor(() =>
      expect(
        reports.filter((report) => report.source === shown).map((report) => report.y),
        "the reopened page started from the top",
      ).toContain(1200),
    );
  });

  it("opens the next revision where the reader left the page in a thread pop-out", async () => {
    const tall = '<div style="height:5000px">report</div>';
    using pages = (() => {
      const urls = [
        `${tall}<script>addEventListener("load",()=>scrollTo(0,1200))</script>`,
        tall,
      ].map((body) =>
        URL.createObjectURL(new Blob([body + FILE_PREVIEW_SCROLL_SCRIPT], { type: "text/html" })),
      );
      return { urls, [Symbol.dispose]: () => urls.forEach((url) => URL.revokeObjectURL(url)) };
    })();
    const [first, second] = pages.urls as [string, string];
    const popoutWindow = window.open("about:blank", "", "popup,width=400,height=300");
    if (popoutWindow === null) throw new Error("expected pop-out window to open");
    using _popout = { [Symbol.dispose]: () => popoutWindow.close() };
    const reports: Array<{ source: MessageEventSource | null; y: number }> = [];
    const onMessage = (event: MessageEvent) => {
      const scroll = readFilePreviewScroll(event.data);
      if (scroll !== undefined) reports.push({ source: event.source, y: scroll.y });
    };
    popoutWindow.addEventListener("message", onMessage);
    using _listener = {
      [Symbol.dispose]: () => popoutWindow.removeEventListener("message", onMessage),
    };
    const frame = (revision: string, src: string) =>
      createPortal(
        <OwnerWindowContext value={popoutWindow}>
          <div
            style={{ display: "flex", flexDirection: "column", height: "300px", width: "400px" }}
          >
            <BrowserDocumentFrame
              src={src}
              title="Report"
              pdf={false}
              documentKey={`report:${revision}`}
              documentId="report"
            />
          </div>
        </OwnerWindowContext>,
        popoutWindow.document.body,
      );
    await using screen = await render(frame("1", first));
    const iframes = () => Array.from(popoutWindow.document.querySelectorAll("iframe"));
    await vi.waitFor(() => expect(reports.map((report) => report.y)).toContain(1200));

    await screen.rerender(frame("2", second));
    await vi.waitFor(() => expect(iframes().map((element) => element.src)).toEqual([second]));
    const shown = iframes()[0]!.contentWindow;
    expect(
      reports.filter((report) => report.source === shown).map((report) => report.y),
      "the next revision was uncovered before it took the reader's position",
    ).toContain(1200);
  });
});

const bridgedFrame = (screen: { getByTitle: (title: string) => { element: () => Element } }) =>
  screen.getByTitle("Links").element() as HTMLIFrameElement;

it("follows in-page links in a page loaded with the bridge", async () => {
  const html = injectHtmlRenderBootstrap(`<!doctype html><html><body><a href="#far">Jump</a>
<div style="height: 3000px"></div><h2 id="far">Far</h2>
<script>addEventListener("scroll", () => parent.postMessage({ type: "scrolled", y: scrollY }, "*"));</script>
</body></html>`);
  const scrolled = vi.fn();
  const listener = new AbortController();
  using _listener = { [Symbol.dispose]: () => listener.abort() };
  window.addEventListener(
    "message",
    (event) => {
      if (event.data?.type === "scrolled") scrolled(event.data.y);
    },
    { signal: listener.signal },
  );
  const url = `data:text/html,${encodeURIComponent(html)}`;
  const created = vi.spyOn(URL, "createObjectURL");
  using _created = { [Symbol.dispose]: () => created.mockRestore() };
  await using screen = await render(
    <HtmlRenderDocument
      src={url}
      bridge={{ url, fullscreen: false, freshSrc: async () => url }}
      title="Links"
      className="h-75 w-100"
    />,
  );
  await vi.waitFor(() => expect(bridgedFrame(screen).srcdoc).toContain("__t3Selection"));
  // The untrusted page never gets a URL of the app's origin, which it could open unsandboxed.
  expect(bridgedFrame(screen).getAttribute("src")).toBeNull();
  expect(created).not.toHaveBeenCalled();
  await page.frameLocator(screen.getByTitle("Links")).getByRole("link").click();
  await vi.waitFor(() => expect(scrolled).toHaveBeenLastCalledWith(expect.any(Number)));
  expect(scrolled.mock.lastCall![0]).toBeGreaterThan(2000);
});

it("hands a bridged page its theme and scroll containment", async () => {
  // Reads the fragment from href: a page that reads location's hash keeps its own URL.
  const html = injectHtmlRenderBootstrap(`<!doctype html><html><body><p>Report</p>
<script>parent.postMessage({
  type: "contained",
  hash: location.href.slice(location.href.indexOf("#")),
  nativeScroll: Element.prototype.scrollIntoView.toString().includes("[native code]"),
  background: getComputedStyle(document.documentElement).getPropertyValue("--background"),
}, "*");</script></body></html>`);
  const reports: Array<Record<string, unknown>> = [];
  const listener = new AbortController();
  using _listener = { [Symbol.dispose]: () => listener.abort() };
  window.addEventListener(
    "message",
    (event) => {
      if (event.data?.type === "contained") reports.push(event.data);
    },
    { signal: listener.signal },
  );
  const url = `data:text/html,${encodeURIComponent(html)}`;
  await using screen = await render(
    <HtmlRenderDocument
      src={url}
      bridge={{ url, fullscreen: false, freshSrc: async () => url }}
      title="Links"
      className="h-75 w-100"
      containScroll
    />,
  );
  await vi.waitFor(() => expect(reports).toHaveLength(1));
  expect(bridgedFrame(screen).srcdoc).toContain("__t3Selection");
  expect(reports[0]).toMatchObject({ nativeScroll: false });
  expect(reports[0]!.hash).toMatch(/^#t3-theme=.*&t3-contain-scroll$/);
  expect(reports[0]!.background).not.toBe("");
});

it.each([
  '<img src="//assets.t3-test.invalid/i.png">',
  "<a href=//example.t3-test.invalid/x>Out</a>",
  "<div style=\"background: url('//assets.t3-test.invalid/b.png')\"></div>",
  '<base href="https://assets.t3-test.invalid/"><img src="i.png">',
])("keeps a page with %s on its own URL", async (markup) => {
  const url = `data:text/html,${encodeURIComponent(
    injectHtmlRenderBootstrap(`<!doctype html><html><body>${markup}</body></html>`),
  )}`;
  await using screen = await render(
    <HtmlRenderDocument
      src={url}
      bridge={{ url, fullscreen: false, freshSrc: async () => url }}
      title="Links"
      className="h-75 w-100"
    />,
  );
  await vi.waitFor(() => expect(bridgedFrame(screen).src).toMatch(/^data:/));
  expect(bridgedFrame(screen).hasAttribute("srcdoc")).toBe(false);
});

describe("a blocked report after load", () => {
  // Stands in for a page whose button runs code the app CSP blocks, long after the page loaded.
  const html = injectHtmlRenderBootstrap(`<!doctype html><html><body><p>Report</p>
<script>addEventListener("load", () => setTimeout(() => parent.postMessage(
  { jsonrpc: "2.0", method: "t3/notifications/blocked" }, "*"), 50));</script>
</body></html>`);
  const url = `data:text/html,${encodeURIComponent(html)}`;

  it("reloads the page from a freshly signed URL", async () => {
    const fresh = `data:text/html,${encodeURIComponent("<p>Fresh</p>")}`;
    const freshSrc = vi.fn(async () => fresh);
    await using screen = await render(
      <HtmlRenderDocument
        src={url}
        bridge={{ url, fullscreen: false, freshSrc }}
        title="Links"
        className="h-75 w-100"
      />,
    );
    await vi.waitFor(() => expect(bridgedFrame(screen).src.startsWith(fresh)).toBe(true));
    expect(freshSrc).toHaveBeenCalledTimes(1);
  });

  it("keeps the rendered page when no URL can be signed", async () => {
    const freshSrc = vi.fn(async () => null);
    await using screen = await render(
      <HtmlRenderDocument
        src={url}
        bridge={{ url, fullscreen: false, freshSrc }}
        title="Links"
        className="h-75 w-100"
      />,
    );
    await vi.waitFor(() => expect(freshSrc).toHaveBeenCalledTimes(1));
    await freshSrc.mock.results[0]!.value;
    expect(bridgedFrame(screen).srcdoc).toContain("__t3Selection");
    expect(bridgedFrame(screen).getAttribute("src")).toBeNull();
  });
});

// Last in the file: a meta CSP cannot be removed once added. It stands in for the desktop shell's,
// which a srcdoc document inherits and which blocks remote scripts.
describe("HtmlRenderFrame under an app CSP", () => {
  it("loads a page the CSP would break from its own URL, without the bridge", async () => {
    const policy = document.createElement("meta");
    policy.httpEquiv = "Content-Security-Policy";
    policy.content = "script-src 'self' 'unsafe-inline' 'unsafe-eval'";
    document.head.append(policy);
    const reports: Array<Record<string, unknown>> = [];
    const listener = new AbortController();
    using _listener = { [Symbol.dispose]: () => listener.abort() };
    window.addEventListener(
      "message",
      (event) => {
        if (event.data?.type === "loaded") reports.push(event.data);
      },
      { signal: listener.signal },
    );
    asset.html = injectHtmlRenderBootstrap(`<!doctype html><html><head>
<style>#styled { color: rgb(1, 2, 3); }</style>
<script src="https://cdn.t3-test.invalid/chart.js"></script>
</head><body><p id="styled">Report</p>
<img id="pixel" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==">
<script>addEventListener("load", () => parent.postMessage({
  type: "loaded",
  srcdoc: location.href.startsWith("about:srcdoc"),
  bridged: !!window.__t3Selection,
  style: getComputedStyle(document.getElementById("styled")).color,
  image: document.getElementById("pixel").naturalWidth,
}, "*"));</script></body></html>`);
    const threadRef = scopeThreadRef(EnvironmentId.make("local"), ThreadId.make("thread"));
    const bridgeRef: { current: HtmlRenderBridge | null } = { current: null };
    const srcdocs: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        const frame = record.target as HTMLIFrameElement;
        if (record.attributeName === "srcdoc" && frame.srcdoc) srcdocs.push(frame.srcdoc);
      }
    });
    observer.observe(document.body, { subtree: true, attributeFilter: ["srcdoc"] });
    using _observer = { [Symbol.dispose]: () => observer.disconnect() };
    const added = new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.addedNodes)
          if (node instanceof HTMLIFrameElement && node.srcdoc) srcdocs.push(node.srcdoc);
    });
    added.observe(document.body, { subtree: true, childList: true });
    using _added = { [Symbol.dispose]: () => added.disconnect() };
    await using screen = await render(
      <HtmlRenderFrame
        environmentId={threadRef.environmentId}
        htmlRender={{ attachmentId: "render-csp", title: "Report", height: 240 }}
        threadRef={threadRef}
        bridgeRef={bridgeRef}
      />,
    );

    await vi.waitFor(() =>
      expect(reports.at(-1)).toEqual({
        type: "loaded",
        srcdoc: false,
        bridged: false,
        style: "rgb(1, 2, 3)",
        image: 1,
      }),
    );
    // The bridged page was built and loaded; its blocked report sent the frame to the page's URL.
    expect(srcdocs.some((doc) => doc.includes("__t3Selection"))).toBe(true);
    expect((screen.getByTitle("Report").element() as HTMLIFrameElement).src).toMatch(/^data:/);
    // Without a bridge a reveal settles at once, and says nothing about the text.
    await expect(
      bridgeRef.current?.highlight(createAssistantTextSelector("Report", 0, 6)!),
    ).resolves.toEqual({ found: false, unavailable: true });
  });
});

// Mirrors makeDesktopContentSecurityPolicy in apps/desktop/src/electron/ElectronProtocol.ts.
const DESKTOP_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://challenges.cloudflare.com",
  "connect-src 'self' blob: http: https: ws: wss:",
  "img-src 'self' t3code: blob: data: http: https:",
  "media-src 'self' t3code: blob: http: https:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' t3code: data:",
  "worker-src 'self' blob:",
  "frame-src 'self' blob: http: https:",
  "object-src 'self' blob: http: https:",
  "form-action 'self'",
].join("; ");

describe("HtmlRenderFrame under the desktop CSP", () => {
  it("inlines a cross-origin CDN script so the page runs and cites under the desktop CSP", async () => {
    const policy = document.createElement("meta");
    policy.httpEquiv = "Content-Security-Policy";
    policy.content = DESKTOP_CSP;
    document.head.append(policy);

    setHtmlRenderRestrictiveCspForTest(true);
    using _desktop = {
      [Symbol.dispose]: () => setHtmlRenderRestrictiveCspForTest(undefined),
    };

    const cdnUrl = "https://cdn.t3-test.invalid/chart-lib.js";
    const cdnScript = `window.renderChart = (el) => { el.textContent = "Chart revenue grew 42%."; };`;
    const realFetch = globalThis.fetch.bind(globalThis);
    using _fetch = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const requestUrl =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (requestUrl === cdnUrl) {
        expect(init?.credentials).toBe("omit");
        expect(init?.mode).toBe("cors");
        return Promise.resolve(
          new Response(cdnScript, {
            status: 200,
            headers: {
              "content-type": "application/javascript",
              "access-control-allow-origin": "*",
            },
          }),
        );
      }
      return realFetch(input, init);
    });

    const pageHtml = injectHtmlRenderBootstrap(`<!doctype html><html><head>
<style>@font-face { font-family: BlockedFont; src: url("https://fonts.t3-test.invalid/missing.woff2") format("woff2"); } body { font-family: BlockedFont, sans-serif; }</style>
<script src="${cdnUrl}"></script>
</head><body><h1>Report</h1><p id="chart"></p><p>Closing line.</p>
<script>
  window.renderChart(document.getElementById("chart"));
  parent.postMessage({ type: "desktop-rendered", text: document.getElementById("chart").textContent }, "*");
  addEventListener("message", (event) => {
    if (event.data?.type !== "select") return;
    const text = document.getElementById("chart").firstChild;
    const range = document.createRange();
    range.setStart(text, text.data.indexOf("grew"));
    range.setEnd(text, text.data.indexOf("."));
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  });
</script></body></html>`);
    const rendered = vi.fn();
    const msgListener = new AbortController();
    using _msgListener = { [Symbol.dispose]: () => msgListener.abort() };
    window.addEventListener(
      "message",
      (event) => {
        if (event.data?.type === "desktop-rendered") rendered(event.data.text);
      },
      { signal: msgListener.signal },
    );
    const blobUrl = URL.createObjectURL(new Blob([pageHtml], { type: "text/html" }));
    asset.url = blobUrl;
    using _blob = {
      [Symbol.dispose]: () => {
        asset.url = null;
        URL.revokeObjectURL(blobUrl);
      },
    };

    const onCite = vi.fn(() => true);
    await using screen = await render(<CitableRender onCite={onCite} />);
    await vi.waitFor(() => expect(rendered).toHaveBeenCalledWith("Chart revenue grew 42%."));

    const frameTarget = screen.getByTitle("Report");
    const frame = frameTarget.element() as HTMLIFrameElement;
    expect(frame.srcdoc).toContain("__t3Selection");
    expect(frame.getAttribute("src")).toBeNull();

    // Focus from the host: Playwright's frameLocator cannot enter a frame under a CSP without unsafe-eval.
    await frameTarget.click();
    await expect.element(frameTarget).toHaveFocus();
    frame.contentWindow?.postMessage({ type: "select" }, "*");

    const toolbar = page.getByRole("toolbar", { name: "Selection actions" });
    await expect.element(toolbar).toBeVisible();
    await toolbar.getByRole("button", { name: "Cite selection in composer" }).click();
    expect(onCite).toHaveBeenCalledWith(
      expect.objectContaining({ text: "grew 42%" }),
      expect.objectContaining({ kind: "html-render", frame }),
    );
  });

  it("falls back to the plain URL without Cite when fetching a remote CDN script fails", async () => {
    setHtmlRenderRestrictiveCspForTest(true);
    using _desktop = {
      [Symbol.dispose]: () => setHtmlRenderRestrictiveCspForTest(undefined),
    };

    const missingUrl = "https://cdn.t3-test.invalid/missing-lib.js";
    const fetchedUrls: string[] = [];
    const realFetch = globalThis.fetch.bind(globalThis);
    using _fetch = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const requestUrl =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      fetchedUrls.push(requestUrl);
      if (requestUrl === missingUrl) {
        return Promise.resolve(new Response("Not Found", { status: 404 }));
      }
      return realFetch(input, init);
    });

    const pageHtml = injectHtmlRenderBootstrap(`<!doctype html><html><head>
<script src="${missingUrl}"></script>
</head><body><p>Fallback report</p></body></html>`);
    const blobUrl = URL.createObjectURL(new Blob([pageHtml], { type: "text/html" }));
    asset.url = blobUrl;
    using _blob = {
      [Symbol.dispose]: () => {
        asset.url = null;
        URL.revokeObjectURL(blobUrl);
      },
    };

    const threadRef = scopeThreadRef(EnvironmentId.make("local"), ThreadId.make("thread"));
    const bridgeRef: { current: HtmlRenderBridge | null } = { current: null };
    await using screen = await render(
      <HtmlRenderFrame
        environmentId={threadRef.environmentId}
        htmlRender={{ attachmentId: "render-desktop-fallback", title: "Report", height: 240 }}
        threadRef={threadRef}
        bridgeRef={bridgeRef}
      />,
    );

    await vi.waitFor(() =>
      expect((screen.getByTitle("Report").element() as HTMLIFrameElement).src).toMatch(/^blob:/),
    );
    expect(fetchedUrls).toContain(missingUrl);
    expect(
      (screen.getByTitle("Report").element() as HTMLIFrameElement).hasAttribute("srcdoc"),
    ).toBe(false);
    await expect(
      bridgeRef.current?.highlight(createAssistantTextSelector("Fallback report", 0, 8)!),
    ).resolves.toEqual({ found: false, unavailable: true });
  });
});

import type { LegendListRef } from "@legendapp/list/react";
import { EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it, vi } from "vite-plus/test";

import "~/index.css";
import { render } from "../../../test/render";

import { toastManager } from "../ui/toast";
import { AssistantCitationSource, type AssistantCitationTarget } from "./AssistantCitationSource";

const SPACER = 1000;
const FRAME_HEIGHT = 400;
const VIEWPORT_HEIGHT = 300;
// The reveal leaves a third of the viewport (capped at 120px) above what it shows.
const LEAD = Math.min(120, VIEWPORT_HEIGHT / 3);

function renderCitedFrame(reveal: RevealInFrame) {
  const scrollTo = vi.fn<(offset: number) => void>();
  const listRef: { current: LegendListRef | null } = { current: null };
  const request: AssistantCitationTarget = {
    key: "activation-1",
    citation: {
      version: 1,
      environmentId: EnvironmentId.make("local"),
      threadId: ThreadId.make("thread"),
      messageId: MessageId.make("render-item"),
      text: "grew",
      start: 0,
      end: 4,
      prefix: "",
      suffix: "",
    },
    activationRef: { current: { scrolled: false, dismissed: false } },
    onComplete: vi.fn(),
  };
  const ui = (
    <div
      data-testid="timeline"
      style={{ height: VIEWPORT_HEIGHT, overflow: "auto", width: 400, position: "relative" }}
      ref={(scrollNode) => {
        if (scrollNode === null) return;
        listRef.current = {
          getScrollableNode: () => scrollNode,
          getState: () => ({
            indexByKey: () => 0,
            sizeAtIndex: () => FRAME_HEIGHT,
            get scroll() {
              return scrollNode.scrollTop;
            },
            listenToPosition: () => () => {},
            listen: () => () => {},
          }),
          scrollToOffset: async ({ offset }: { offset: number }) => {
            scrollTo(offset);
            scrollNode.scrollTop = offset;
          },
        } as unknown as LegendListRef;
      }}
    >
      <div style={{ height: SPACER }} />
      <AssistantCitationSource
        messageId={MessageId.make("render-item")}
        itemKey="render-item"
        request={request}
        listRef={listRef}
        revealInFrame={reveal}
      >
        <iframe
          data-html-render-frame=""
          sandbox=""
          title="Report"
          style={{ display: "block", height: FRAME_HEIGHT, width: 300, border: 0 }}
        />
      </AssistantCitationSource>
      <div style={{ height: 2000 }} />
    </div>
  );
  return { ui, scrollTo, request };
}

type RevealInFrame = NonNullable<Parameters<typeof AssistantCitationSource>[0]["revealInFrame"]>;

describe("AssistantCitationSource HTML render reveal", () => {
  it.each([
    { name: "the quote the page reports", top: 200, expected: SPACER + 200 - LEAD },
    // A page can report any rect; the reveal never leaves the frame.
    { name: "a rect past the frame, clamped", top: 50_000, expected: SPACER + FRAME_HEIGHT - LEAD },
  ])("scrolls the timeline to $name", async ({ top, expected }) => {
    const reveal = vi.fn<RevealInFrame>(async () => ({
      found: true,
      rect: { left: 10, top, right: 60, bottom: top + 20 },
    }));
    const { ui, scrollTo, request } = renderCitedFrame(reveal);
    await using _screen = await render(ui);
    await vi.waitFor(() => expect(scrollTo).toHaveBeenLastCalledWith(expected));
    // First the row, then the quote inside it.
    expect(scrollTo).toHaveBeenNthCalledWith(1, SPACER - LEAD);
    expect(reveal).toHaveBeenCalledWith(request.citation);
    expect(request.onComplete).toHaveBeenCalled();
  });

  it("shows the page without a warning when no bridge answers", async () => {
    const toast = vi.spyOn(toastManager, "add").mockImplementation(() => "toast");
    using _toast = { [Symbol.dispose]: () => toast.mockRestore() };
    const { ui, scrollTo, request } = renderCitedFrame(async () => ({
      found: false,
      unavailable: true,
    }));
    await using _screen = await render(ui);
    await vi.waitFor(() => expect(request.activationRef.current.dismissed).toBe(true));
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith(SPACER - LEAD);
    expect(toast).not.toHaveBeenCalled();
  });

  it("says the quote changed when the page no longer has it", async () => {
    const toast = vi.spyOn(toastManager, "add").mockImplementation(() => "toast");
    using _toast = { [Symbol.dispose]: () => toast.mockRestore() };
    const { ui, scrollTo, request } = renderCitedFrame(async () => ({ found: false }));
    await using _screen = await render(ui);
    await vi.waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ type: "warning", title: "The quoted text has changed" }),
      ),
    );
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(request.activationRef.current.dismissed).toBe(true);
  });
});

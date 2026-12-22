import { describe, expect, it } from "vite-plus/test";

import { frameRectToHost, htmlRenderSelectionPlacement } from "./htmlRenderSelection";

const frame = { left: 100, top: 200, right: 900, bottom: 1200 };
const line = { left: 10, top: 20, right: 110, bottom: 40 };

describe("frameRectToHost", () => {
  it.each([
    [1, { left: 110, top: 220, right: 210, bottom: 240 }],
    [1.5, { left: 115, top: 230, right: 265, bottom: 260 }],
    [0.5, { left: 105, top: 210, right: 155, bottom: 220 }],
  ])("offsets by the frame and scales by zoom %s", (zoom, expected) => {
    expect(frameRectToHost(line, frame, zoom)).toEqual(expected);
  });

  it("clamps a forged rect to the frame", () => {
    expect(
      frameRectToHost({ left: -5_000, top: 5_000, right: 5_000, bottom: 6_000 }, frame, 1),
    ).toEqual({ left: 100, top: 1200, right: 900, bottom: 1200 });
  });
});

describe("htmlRenderSelectionPlacement", () => {
  const bounds = { left: 0, top: 0, right: 1000, bottom: 800 };

  it("places the toolbar at the translated selection and hides it once scrolled away", () => {
    expect(
      htmlRenderSelectionPlacement({ rects: [line], anchorLeft: 8 }, frame, 1, bounds),
    ).toEqual({ bounds, selection: { top: 220, bottom: 240 }, anchorLeft: 108 });
    const scrolled = { ...frame, top: -2_000, bottom: -1_000 };
    expect(
      htmlRenderSelectionPlacement({ rects: [line], anchorLeft: 8 }, scrolled, 1, bounds),
    ).toBeNull();
    // A rect outside the frame clamps to zero area, so it never shows a toolbar.
    expect(
      htmlRenderSelectionPlacement(
        { rects: [{ left: 0, top: 2_000, right: 100, bottom: 2_020 }], anchorLeft: 0 },
        frame,
        1,
        bounds,
      ),
    ).toBeNull();
  });
});

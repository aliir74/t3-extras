import { expect, it } from "vite-plus/test";

import { userEvent } from "vite-plus/test/browser";
import "../index.css";
import { act, render } from "../../test/render";
import { useExtras } from "./extrasStore";
import { SlideToCompare } from "./SlideToCompare";

const picture = (width: number, height: number, fill: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${fill}"/></svg>`,
  )}`;

function Table({ second }: { readonly second: "pair" | "video" }) {
  return (
    <SlideToCompare>
      <table>
        <tbody>
          <tr>
            <td>
              <img alt="Before" src={picture(200, 100, "red")} />
            </td>
            <td>
              <img alt="After" src={picture(200, 100, "blue")} />
            </td>
          </tr>
          <tr>
            <td>{second === "pair" ? <img alt="" src={picture(90, 90, "red")} /> : "a video"}</td>
            <td>{second === "pair" ? <img alt="" src={picture(90, 90, "blue")} /> : "a video"}</td>
          </tr>
        </tbody>
      </table>
    </SlideToCompare>
  );
}

const sliders = (root: Element) => root.querySelectorAll("[data-x-compare-slider]");
const shown = (root: Element) =>
  [...root.querySelectorAll("tr")].filter((row) => row.checkVisibility()).length;

it("slides every pair and leaves no table behind", async () => {
  await using view = await render(<Table second="pair" />);
  const { container } = view;
  await expect.poll(() => sliders(container).length).toBe(2);
  expect(shown(container)).toBe(0);
});

it("keeps a row that is not a pair, and gives the table back when it is off", async () => {
  await using view = await render(<Table second="video" />);
  const { container } = view;
  await expect.poll(() => sliders(container).length).toBe(1);
  expect(shown(container)).toBe(1);
  await act(() => useExtras.getState().setOn("compare", false));
  using _ = { [Symbol.dispose]: () => useExtras.getState().setOn("compare", true) };
  expect(sliders(container).length).toBe(0);
  expect(shown(container)).toBe(2);
  expect(container.querySelector("button")).toBeNull();
});

it("keeps the handle distinct on white screenshots and follows the keyboard", async () => {
  await using view = await render(
    <SlideToCompare>
      <img alt="Before" src={picture(400, 160, "white")} />
      <img alt="After" src={picture(400, 160, "white")} />
    </SlideToCompare>,
  );
  const slider = view.getByRole("slider");
  await expect.element(slider).toBeVisible();
  const seam = view.container.querySelector<HTMLElement>(
    "[data-x-compare-slider] > span[aria-hidden]",
  )!;
  const handle = seam.querySelector("span")!;
  expect(getComputedStyle(seam).backgroundColor).not.toBe("rgb(255, 255, 255)");
  expect(seam.getBoundingClientRect().width).toBeGreaterThanOrEqual(3);
  expect(handle.getBoundingClientRect().width).toBeGreaterThanOrEqual(36);
  const start = handle.getBoundingClientRect().left;
  (slider.element() as HTMLInputElement).focus();
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(() => handle.getBoundingClientRect().left).toBeGreaterThan(start);
});

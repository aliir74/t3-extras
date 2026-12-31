import { RunId } from "@t3tools/contracts/baseSchemas";
import { expect, it, vi } from "vite-plus/test";
import { act, render } from "../../test/render";
import { useExtras } from "./extrasStore";
import { InlineReply, InlineReplyContext } from "./InlineReply";

const origin = { threadKey: "local:one", runId: RunId.make("run-1") };
const card = { multiple: false, choices: ["Build the preview", "Show the plan"] };

it("requires a trusted click on a current, enabled card with unchanged text", async () => {
  const send = vi.fn(async () => {});
  const reply = (target: typeof origin | null) => (
    <InlineReplyContext value={target ? { target, send } : null}>
      <InlineReply card={card} origin={origin} />
    </InlineReplyContext>
  );
  await using screen = await render(reply(null));
  expect(screen.container.querySelector("button")).toBeNull();
  await screen.rerender(reply({ ...origin, threadKey: "remote:one" }));
  expect(screen.container.querySelector("button")).toBeNull();
  await screen.rerender(reply({ ...origin, runId: RunId.make("run-2") }));
  expect(screen.container.querySelector("button")).toBeNull();
  await screen.rerender(reply(origin));
  using _ = { [Symbol.dispose]: () => useExtras.getState().setOn("inlineReplies", true) };
  await act(() => useExtras.getState().setOn("inlineReplies", false));
  expect(screen.container.querySelector("button")).toBeNull();
  await act(() => useExtras.getState().setOn("inlineReplies", true));
  const button = screen.getByRole("button", { name: "Send Build the preview" });
  (button.element() as HTMLButtonElement).click();
  const label = screen.container.querySelector("bdi")!;
  label.textContent = "Other";
  await screen.getByRole("button", { name: "Send Build the preview" }).click();
  expect(send).not.toHaveBeenCalled();
  label.textContent = "Build the preview";
  await button.click();
  expect(send).toHaveBeenCalledExactlyOnceWith(origin, "Build the preview");
  await expect.element(screen.getByRole("button", { name: "Send Show the plan" })).toBeDisabled();
});

it("only submits the previewed combination, in card order", async () => {
  const send = vi.fn(async () => {});
  await using screen = await render(
    <InlineReplyContext value={{ target: origin, send }}>
      <InlineReply card={{ ...card, multiple: true }} origin={origin} />
    </InlineReplyContext>,
  );
  await screen.getByRole("button", { name: "Select Show the plan", exact: true }).click();
  await screen.getByRole("button", { name: "Select Build the preview", exact: true }).click();
  expect(send).not.toHaveBeenCalled();
  const combined = "Build the preview, Show the plan";
  await screen.getByRole("button", { name: `Send ${combined}` }).click();
  expect(send).toHaveBeenCalledExactlyOnceWith(origin, combined);
});

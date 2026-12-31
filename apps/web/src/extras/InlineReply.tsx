// oxlint-disable t3code/no-untranslated-copy -- the optional desktop extras use English labels
import type { RunId } from "@t3tools/contracts/baseSchemas";
import { CheckIcon, SendIcon } from "lucide-react";
import { createContext, use, useState, type MouseEvent } from "react";

import { Button } from "../components/ui/button";
import { useExtraOn, useExtras } from "./extrasStore";
import type { ReplyCard } from "./inlineReply.logic";

export type ReplyTarget = { readonly threadKey: string; readonly runId: RunId };
export const InlineReplyContext = createContext<{
  readonly target: ReplyTarget;
  readonly send: (origin: ReplyTarget, text: string) => Promise<void>;
} | null>(null);

export function InlineReply({ card, origin }: { card: ReplyCard; origin: ReplyTarget }) {
  const channel = use(InlineReplyContext);
  const enabled = useExtraOn("inlineReplies");
  if (
    !enabled ||
    !channel ||
    channel.target.threadKey !== origin.threadKey ||
    channel.target.runId !== origin.runId
  )
    return null;
  return <ReplyControls card={card} send={(text) => channel.send(origin, text)} />;
}

function ReplyControls({ card, send }: { card: ReplyCard; send: (text: string) => Promise<void> }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [status, setStatus] = useState<"ready" | "sending" | "sent" | "failed">("ready");
  const busy = status === "sending" || status === "sent";
  const combined = card.choices.filter((label) => selected.includes(label)).join(", ");
  const submit = (event: MouseEvent<HTMLButtonElement>, text: string) => {
    const settings = useExtras.getState();
    if (
      busy ||
      !text ||
      !settings.enabled ||
      !settings.on.inlineReplies ||
      !event.isTrusted ||
      event.detail > 1 ||
      event.currentTarget.textContent !== text
    )
      return;
    setStatus("sending");
    void send(text).then(
      () => setStatus("sent"),
      () => setStatus("failed"),
    );
  };
  return (
    <div className="mt-2 flex flex-col items-start gap-2 rounded-xl border border-border bg-muted/30 p-3">
      <div className="text-xs font-medium text-muted-foreground">
        {card.multiple ? "Select replies to send together" : "Send a reply to this thread"}
      </div>
      <div className="flex w-full flex-wrap gap-2">
        {card.choices.map((label) => {
          const picked = selected.includes(label);
          return (
            <div key={label} className="min-w-0 max-w-full">
              <Button
                size="sm-multiline"
                variant={picked ? "secondary" : "outline"}
                aria-label={card.multiple ? `Select ${label}` : `Send ${label}`}
                disabled={busy}
                aria-pressed={card.multiple ? picked : undefined}
                onClick={(event) => {
                  if (!card.multiple) return submit(event, label);
                  if (event.isTrusted)
                    setSelected(
                      picked ? selected.filter((item) => item !== label) : [...selected, label],
                    );
                }}
              >
                {card.multiple ? picked ? <CheckIcon /> : null : <SendIcon />}
                <bdi className="min-w-0 wrap-anywhere">{label}</bdi>
              </Button>
            </div>
          );
        })}
      </div>
      {card.multiple && (
        <div className="flex w-full flex-col items-start gap-1.5">
          <span className="text-xs text-muted-foreground">Send this reply</span>
          <Button
            size="sm-multiline"
            aria-label={combined ? `Send ${combined}` : undefined}
            disabled={busy || !combined}
            onClick={(event) => submit(event, combined)}
          >
            <SendIcon />
            <bdi className="min-w-0 wrap-anywhere">{combined || "Select at least one choice"}</bdi>
          </Button>
        </div>
      )}
      {status === "failed" && (
        <p role="alert" className="text-xs text-destructive">
          Could not confirm delivery. Check the thread before retrying.
        </p>
      )}
    </div>
  );
}

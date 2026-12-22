export interface SpineMessage {
  readonly id: string;
  readonly text: string;
  readonly at: number;
}

const SPINE_MIN_MESSAGES = 3;
const MAX_NODES = 5;
const LONG_BREAK_MS = 2 * 60 * 60_000;

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** How much a message turned the thread: a long ask, or the first one after a break. */
function weight(message: SpineMessage, previous: SpineMessage | undefined): number {
  const size = Math.min(words(message.text), 40);
  const pause = previous && message.at - previous.at >= LONG_BREAK_MS ? 20 : 0;
  return size + pause;
}

/** The first ask, the latest ask and up to three between them that turned the thread, in order. */
export function spineNodes(messages: ReadonlyArray<SpineMessage>): ReadonlyArray<SpineMessage> {
  if (messages.length < SPINE_MIN_MESSAGES) return [];
  const middle = messages
    .slice(1, -1)
    .map((message, index) => ({ message, weight: weight(message, messages[index]) }))
    // "yes", "go on" and "settle" move the work but say nothing about it.
    .filter((entry) => words(entry.message.text) >= 4)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, MAX_NODES - 2)
    .map((entry) => entry.message)
    .sort((a, b) => a.at - b.at);
  return [messages[0]!, ...middle, messages.at(-1)!];
}

/** The first sentence, short enough for one or two lines. */
export function spineLabel(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  const sentence = /^.{12,}?[.?!](?=\s|$)/.exec(line)?.[0] ?? line;
  return sentence.length > 72 ? `${sentence.slice(0, 70).trimEnd()}…` : sentence;
}

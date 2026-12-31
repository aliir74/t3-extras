export interface ReplyCard {
  readonly multiple: boolean;
  readonly choices: ReadonlyArray<string>;
}

// Only the final comment of the fetched document can opt in. Never read the live iframe.
export function readReplyCard(html: string): ReplyCard | null {
  const marker = "<!--t3-reply:";
  const start = html.indexOf(marker);
  if (start < 0 || html.length - start > 2048 || start !== html.lastIndexOf(marker)) return null;
  const match = /^<!--t3-reply:(single|multiple) (\[.*\])-->\s*$/u.exec(html.slice(start));
  if (!match) return null;
  let labels: unknown;
  try {
    labels = JSON.parse(match[2]!);
  } catch {
    return null;
  }
  if (!Array.isArray(labels) || labels.length < 1 || labels.length > 6) return null;
  const choices: string[] = [];
  for (const label of labels) {
    if (
      typeof label !== "string" ||
      label.length > 80 ||
      !/^[\p{L}\p{N}][\p{L}\p{N}\p{M} .,'’!?()&+-]*$/u.test(label) ||
      /\p{Default_Ignorable_Code_Point}|  | $|--/u.test(label) ||
      choices.includes(label)
    )
      return null;
    choices.push(label);
  }
  return { multiple: match[1] === "multiple", choices };
}

interface Node {
  readonly type: string;
  readonly tagName?: string;
  readonly value?: string;
  readonly properties?: Readonly<Record<string, unknown>>;
  readonly children?: ReadonlyArray<Node>;
}

const textOf = (node: Node): string =>
  node.type === "text"
    ? (node.value ?? "")
    : node.tagName === "img"
      ? String(node.properties?.alt ?? "")
      : (node.children ?? []).map(textOf).join(" ");

const find = (node: Node, tag: string): Node[] => [
  ...(node.tagName === tag ? [node] : []),
  ...(node.children ?? []).flatMap((child) => find(child, tag)),
];

const isPair = (labels: ReadonlyArray<string>) =>
  labels.length === 2 && /\bbefore\b/i.test(labels[0]!) && /\bafter\b/i.test(labels[1]!);

/** Two images named before and after in one paragraph, or images under a Before | After table header. */
export function isBeforeAfter(node: Node | undefined): boolean {
  if (!node) return false;
  const images = find(node, "img");
  if (node.tagName === "table") {
    return images.length >= 2 && isPair(find(node, "th").map(textOf));
  }
  return images.length === 2 && isPair(images.map(textOf));
}

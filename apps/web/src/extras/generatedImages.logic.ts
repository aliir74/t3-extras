// The Codex adapter appends blank-alt embeds after the final answer. Limit the
// heuristic to the generated file suffix after closing alerts.
const generated =
  /^!\[\]\(<(?:\/|[A-Za-z]:\/)[^<>\r\n]*\/\.codex\/generated_images\/[^/<>\r\n]+\/exec-[\w-]+\.png>\)$/;
const alert = /^> \[!(?:CAUTION|WARNING|IMPORTANT|NOTE|TIP)\]$/;

export function splitGeneratedImages(text: string) {
  if (!text.includes("/.codex/generated_images/")) return null;
  const lines = text.trimEnd().split(/\r?\n/);
  let end = lines.length;
  let count = 0;
  while (end >= 2 && generated.test(lines[end - 1]!) && lines[end - 2] === "") {
    end -= 2;
    count++;
  }
  if (!count) return null;
  const body = lines.slice(0, end).join("\n").trimEnd();
  const footer = body
    .replace(/(?:^|\n)~~no-visual:[^\n]+~~$/i, "")
    .trimEnd()
    .split("\n");
  for (let i = footer.length - 1; i >= 0 && footer[i]!.startsWith(">"); i--) {
    if (alert.test(footer[i]!)) {
      return { body, images: lines.slice(end + 1).join("\n"), count };
    }
  }
  return null;
}

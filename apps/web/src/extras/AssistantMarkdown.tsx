// oxlint-disable t3code/no-untranslated-copy -- optional Extras UI
import { useState, type ComponentProps } from "react";
import ChatMarkdown from "../components/ChatMarkdown";
import { useExtraOn } from "./extrasStore";
import { splitGeneratedImages } from "./generatedImages.logic";
import { splitStatus } from "./statusBars.logic";

export function AssistantMarkdown(props: ComponentProps<typeof ChatMarkdown>) {
  const enabled = useExtraOn("generatedImages");
  const last = useExtraOn("statusBars");
  const group = (enabled || last) && !props.isStreaming ? splitGeneratedImages(props.text) : null;
  const footer = last && group ? splitStatus(group.body) : null;
  const body = footer?.body ?? group?.body ?? props.text;
  const text = !enabled && group ? [body, group.images].filter(Boolean).join("\n\n") : body;
  return (
    <>
      {text || !group ? <ChatMarkdown {...props} text={text} /> : null}
      {enabled && group && (
        <GeneratedImages
          key={props.streamingId}
          count={group.count}
          images={group.images}
          props={props}
        />
      )}
      {footer && <ChatMarkdown {...props} text={footer.bars} speechOffsets={false} />}
    </>
  );
}

function GeneratedImages({
  count,
  images,
  props,
}: {
  readonly count: number;
  readonly images: string;
  readonly props: ComponentProps<typeof ChatMarkdown>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details className="mt-2" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="w-fit cursor-pointer rounded-sm py-1 text-sm text-muted-foreground hover:text-foreground">
        {count} {count === 1 ? "generated image" : "generated images"}
      </summary>
      {open && <ChatMarkdown {...props} text={images} speechOffsets={false} />}
    </details>
  );
}

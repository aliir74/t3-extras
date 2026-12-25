// oxlint-disable t3code/no-untranslated-copy -- optional Extras UI
import { useState, type ComponentProps } from "react";
import ChatMarkdown from "../components/ChatMarkdown";
import { useExtraOn } from "./extrasStore";
import { splitGeneratedImages } from "./generatedImages.logic";

export function AssistantMarkdown(props: ComponentProps<typeof ChatMarkdown>) {
  const enabled = useExtraOn("generatedImages");
  const group = enabled && !props.isStreaming ? splitGeneratedImages(props.text) : null;
  return (
    <>
      <ChatMarkdown {...props} text={group?.body ?? props.text} />
      {group && (
        <GeneratedImages
          key={props.streamingId}
          count={group.count}
          images={group.images}
          props={props}
        />
      )}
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

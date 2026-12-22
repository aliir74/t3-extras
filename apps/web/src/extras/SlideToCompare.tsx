// oxlint-disable t3code/no-untranslated-copy -- a personal build with one reader, in English
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { Button } from "../components/ui/button";
import { useExtraOn } from "./extrasStore";

interface Pair {
  /** The table row it came from; 0 for a paragraph. */
  readonly row: number;
  readonly before: string;
  readonly after: string;
  readonly ratio: number;
  readonly width: number;
}

const loaded = (image: HTMLImageElement) => image.complete && image.naturalWidth > 0;

/** Two loaded images of one shape. Other pairs cannot line up. */
function pairIn(holder: Element, row: number): Pair[] {
  const images = [...holder.querySelectorAll("img")];
  const [before, after] = images;
  if (images.length !== 2 || !before || !after || !loaded(before) || !loaded(after)) return [];
  const ratio = before.naturalWidth / before.naturalHeight;
  if (Math.abs(ratio - after.naturalWidth / after.naturalHeight) > 0.01 * ratio) return [];
  return [
    {
      row,
      before: before.currentSrc || before.src,
      after: after.currentSrc || after.src,
      ratio,
      width: before.naturalWidth,
    },
  ];
}

const rowsOf = (container: Element) => [...container.querySelectorAll("tbody tr")];

/** Puts each before and after pair on the same spot. Rows that are not a pair, such as videos, stay. */
export function SlideToCompare({ children }: { readonly children: ReactNode }) {
  const on = useExtraOn("compare");
  const container = useRef<HTMLDivElement>(null);
  const [pairs, setPairs] = useState<ReadonlyArray<Pair>>([]);
  const [apart, setApart] = useState(false);
  const sliding = on && pairs.length > 0 && !apart;
  const read = () => {
    if (!container.current) return;
    const rows = rowsOf(container.current);
    const next = (rows.length > 0 ? rows : [container.current]).flatMap(pairIn);
    // A streaming reply reads again on every render, so an unchanged pair must not set state.
    if (next.length > 0 && JSON.stringify(next) !== JSON.stringify(pairs)) setPairs(next);
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- image sizes and the rows of a rendered table exist only in the DOM
  useLayoutEffect(() => {
    read();
    const element = container.current;
    if (!element || !sliding) return;
    // The originals stay mounted: they renew their signed URLs and stay one click away.
    const rows = rowsOf(element);
    const covered = pairs.flatMap((pair) => rows[pair.row] ?? []);
    const hidden = covered.length < rows.length ? covered : [element];
    for (const part of hidden) part.toggleAttribute("hidden", true);
    return () => {
      for (const part of hidden) part.toggleAttribute("hidden", false);
    };
  });
  return (
    <div>
      {sliding ? pairs.map((pair) => <Slider key={pair.row} pair={pair} />) : null}
      <div ref={container} onLoad={read}>
        {children}
      </div>
      {on && pairs.length > 0 ? (
        <Button size="xs" variant="ghost-muted" onClick={() => setApart(!apart)}>
          {apart ? "Slide to compare" : "Show side by side"}
        </Button>
      ) : null}
    </div>
  );
}

/** The seam drags, or moves with the arrow keys. */
function Slider({ pair }: { readonly pair: Pair }) {
  const [seam, setSeam] = useState(50);
  return (
    <div
      data-x-compare-slider
      className="relative my-2 max-w-full overflow-hidden rounded-lg border border-border select-none has-focus-visible:border-ring"
      style={
        {
          aspectRatio: pair.ratio,
          width: `min(100%, ${pair.width}px, ${(pair.ratio * 36).toFixed(2)}rem)`,
          "--seam": `${seam}%`,
        } as CSSProperties
      }
    >
      <img
        src={pair.before}
        alt="Before"
        draggable={false}
        className="absolute inset-0 size-full max-w-none"
      />
      <img
        src={pair.after}
        alt="After"
        draggable={false}
        className="absolute inset-0 size-full max-w-none [clip-path:inset(0_0_0_var(--seam))]"
      />
      <span className="absolute start-2 top-2 rounded bg-black/65 px-1.5 py-0.5 text-2xs text-white">
        Before
      </span>
      <span className="absolute end-2 top-2 rounded bg-black/65 px-1.5 py-0.5 text-2xs text-white">
        After
      </span>
      <span
        aria-hidden
        className="absolute inset-y-0 start-(--seam) w-0.5 -translate-x-1/2 bg-white shadow-md"
      >
        <span className="absolute top-1/2 start-1/2 flex size-7 -translate-1/2 items-center justify-center rounded-full bg-white text-xs text-black shadow-md">
          ‹›
        </span>
      </span>
      <input
        type="range"
        min={0}
        max={100}
        step={0.5}
        value={seam}
        aria-label="Move the seam between before and after"
        onChange={(event) => setSeam(event.currentTarget.valueAsNumber)}
        className="absolute inset-0 size-full cursor-ew-resize opacity-0"
      />
    </div>
  );
}

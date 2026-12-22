const IDLE_MS = 20_000;

/**
 * Marks <html> while the user types. Focus alone does not count, because opening a thread puts the
 * cursor in the composer. extras.css fades both sides while the mark is there.
 */
export function startQuietMargins(): () => void {
  const root = document.documentElement;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const clear = () => {
    clearTimeout(timer);
    root.removeAttribute("data-x-writing");
  };
  const composerOf = (event: Event) =>
    event.target instanceof Element ? event.target.closest(".composer-tiptap") : null;
  const onInput = (event: Event) => {
    const composer = composerOf(event);
    if (!composer) return;
    if (!composer.textContent?.trim()) return clear();
    root.setAttribute("data-x-writing", "");
    clearTimeout(timer);
    timer = setTimeout(clear, IDLE_MS);
  };
  // Sending empties the composer without an input event.
  const onKeyUp = (event: Event) => {
    const composer = composerOf(event);
    if (composer && !composer.textContent?.trim()) clear();
  };
  const onFocusOut = (event: Event) => {
    if (composerOf(event)) clear();
  };
  document.addEventListener("input", onInput);
  document.addEventListener("keyup", onKeyUp);
  document.addEventListener("focusout", onFocusOut);
  return () => {
    clear();
    document.removeEventListener("input", onInput);
    document.removeEventListener("keyup", onKeyUp);
    document.removeEventListener("focusout", onFocusOut);
  };
}

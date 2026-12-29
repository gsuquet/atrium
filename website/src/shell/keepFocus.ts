import { onArrival } from "../router.ts";

const linkTo = (page: HTMLElement, href: string | null) =>
  [...page.querySelectorAll("a")].find((link) => link.getAttribute("href") === href);

export function keepFocus(page: HTMLElement) {
  let last: HTMLElement | undefined;

  const comes = ({ target }: FocusEvent) => {
    last = target instanceof HTMLElement ? target : undefined;
  };
  const goes = () =>
    setTimeout(() => {
      if (last !== document.activeElement) last = undefined;
    });
  const observer = new MutationObserver((changes) => {
    const lost = last;
    if (!lost || document.activeElement !== document.body) return;
    const isRemoved = changes.some(({ removedNodes }) =>
      [...removedNodes].some((removed) => removed.contains(lost)),
    );
    if (!isRemoved) return;
    const same = lost.isConnected ? lost : linkTo(page, lost.getAttribute("href"));
    (same ?? page.querySelector("h1"))?.focus({ preventScroll: true });
  });

  observer.observe(page, { childList: true, subtree: true });
  page.addEventListener("focusin", comes);
  page.addEventListener("focusout", goes);
  const stop = onArrival(() => {
    last = undefined;
  });
  return () => {
    observer.disconnect();
    page.removeEventListener("focusin", comes);
    page.removeEventListener("focusout", goes);
    stop();
  };
}

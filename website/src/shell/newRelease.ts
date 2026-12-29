const mark = "atrium-loaded-again";
const minute = 60_000;

function mayLoadAgain(): boolean {
  try {
    const now = Date.now();
    if (now - Number(sessionStorage.getItem(mark)) < minute) return false;
    sessionStorage.setItem(mark, `${now}`);
    return true;
  } catch {
    return false;
  }
}

const isThere = () =>
  fetch("/", { method: "HEAD" }).then(
    ({ ok }) => ok,
    () => false,
  );

const notAskedFor = new WeakSet<Error>();

export function loadQuietly(load: () => Promise<unknown>, isAskedFor: () => boolean) {
  load().catch((error) => {
    if (!isAskedFor()) notAskedFor.add(error);
  });
}

export function loadNewRelease(reload = () => location.reload()): () => void {
  const cannotOpen = async ({ payload }: VitePreloadErrorEvent) => {
    if ((await isThere()) && !notAskedFor.has(payload) && mayLoadAgain()) reload();
  };
  addEventListener("vite:preloadError", cannotOpen);
  return () => removeEventListener("vite:preloadError", cannotOpen);
}

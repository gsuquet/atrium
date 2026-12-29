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

export function loadNewRelease(reload = () => location.reload()): () => void {
  const cannotOpen = async () => {
    if ((await isThere()) && mayLoadAgain()) reload();
  };
  addEventListener("vite:preloadError", cannotOpen);
  return () => removeEventListener("vite:preloadError", cannotOpen);
}

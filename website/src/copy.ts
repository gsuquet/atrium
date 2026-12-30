import { createSignal } from "solid-js";

export function createCopy(text: () => string) {
  const [result, setResult] = createSignal<"" | "Copied" | "Not copied">("");
  const copy = async () => {
    setResult("");
    try {
      await navigator.clipboard.writeText(text());
      setResult("Copied");
    } catch {
      setResult("Not copied");
    }
  };
  return { result, copy };
}

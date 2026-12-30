export interface Report {
  failed: readonly string[];
  waits: readonly string[];
}

export interface Annotation {
  title: string | null;
  message: string;
}

const title = "atrium";
const longest = 4096;

export function reportLine({ failed, waits }: Report): string | undefined {
  const message = JSON.stringify({ failed, waits });
  if (message.length > longest) return undefined;
  return `::notice title=${title}::${message.replaceAll("%", "%25")}`;
}

const isNames = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((one) => typeof one === "string");

export function reportIn(annotations: readonly Annotation[]): Report | undefined {
  const message = annotations.find((one) => one.title === title)?.message;
  if (message === undefined) return undefined;
  try {
    const { failed, waits } = JSON.parse(message) as Partial<Record<keyof Report, unknown>>;
    return isNames(failed) && isNames(waits) ? { failed, waits } : undefined;
  } catch {
    return undefined;
  }
}

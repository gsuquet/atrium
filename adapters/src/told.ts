export interface Told {
  doing: string;
  milliseconds: number;
  fault?: string;
}

export type Tell = (told: Told) => void;

export const messageOf = (fault: unknown) =>
  fault instanceof Error ? fault.message : String(fault);

export async function timed<Data>(
  tell: Tell | undefined,
  doing: string,
  work: () => Promise<Data>,
): Promise<Data> {
  const start = performance.now();
  const passed = () => Math.round(performance.now() - start);
  try {
    const data = await work();
    tell?.({ doing, milliseconds: passed() });
    return data;
  } catch (error) {
    tell?.({ doing, milliseconds: passed(), fault: messageOf(error) });
    throw error;
  }
}

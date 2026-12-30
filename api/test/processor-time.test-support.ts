import limits from "../../limits.json" with { type: "json" };

const runs = 31;
const runsToWarmUp = 20;

const rows = Array.from({ length: 4000 }, (_, row) => ({
  name: `row-${row}`,
  at: new Date(row * 86_400_000).toISOString(),
  tags: ["one", "two", "three"].map((tag) => `${tag}:${row % 40}`),
  inside: { count: row, isOpen: row % 3 === 0, text: "A long story. ".repeat(5) },
}));
const written = JSON.stringify(rows);

function reference(): number {
  const read = JSON.parse(written) as typeof rows;
  const byTag = Map.groupBy(
    read.flatMap(({ name, tags }) => tags.map((tag) => ({ name, tag }))),
    ({ tag }) => tag,
  );
  const years = read.map(({ at }) => /^(\d+)-/.exec(at)?.[1]).filter(Boolean);
  const sorted = read.toSorted((one, other) => other.at.localeCompare(one.at));
  return JSON.stringify(sorted).length + byTag.size + years.length;
}

async function timeOf(work: () => unknown): Promise<number> {
  const start = process.cpuUsage();
  await work();
  const { user, system } = process.cpuUsage(start);
  return (user + system) / 1000;
}

function middleOf(times: readonly number[]): number {
  const sorted = times.toSorted((one, other) => one - other);
  return sorted[Math.floor(sorted.length / 2)] ?? Number.NaN;
}

interface Times {
  work: readonly number[];
  reference: readonly number[];
}

export const onTheUsualMachine = ({ work, reference }: Times, usual: number): number =>
  (middleOf(work) * usual) / middleOf(reference);

export async function processorTimeOf(prepare: () => Promise<() => Promise<void>>) {
  const times = { work: [] as number[], reference: [] as number[] };
  for (let run = 0; run < runsToWarmUp; run += 1) reference();
  for (let run = 0; run < runs; run += 1) {
    const work = await prepare();
    times.reference.push(await timeOf(reference));
    times.work.push(await timeOf(work));
  }
  const milliseconds = onTheUsualMachine(times, limits.referenceProcessorMilliseconds);
  const here = `${middleOf(times.work).toFixed(1)} here, reference ${middleOf(times.reference).toFixed(2)}`;
  return { milliseconds, said: `${milliseconds.toFixed(1)} ms (${here})` };
}

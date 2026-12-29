import { start } from "./start.ts";
import { clean } from "./words.ts";

try {
  const isFine = await start(process.argv.slice(2), process.env, {
    today: new Date().toISOString().slice(0, 10),
    say: (line) => console.log(line),
  });
  process.exitCode = isFine ? 0 : 1;
} catch (error) {
  console.error(clean((error as Error).message));
  process.exitCode = 1;
}

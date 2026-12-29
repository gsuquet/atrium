import { readFileSync } from "node:fs";

const [report = ""] = process.argv.slice(2);
const address = /[\w.-]+\.workers\.dev/.exec(readFileSync(report, "utf8"))?.[0];
if (!address) throw new Error("Wrangler gave no address on workers.dev");
console.log(`https://${address}`);

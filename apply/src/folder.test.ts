import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { documentsAt } from "./folder.ts";

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "atrium-"));
  mkdirSync(join(folder, "projects/shop"), { recursive: true });
  mkdirSync(join(folder, "clusters"));
});
afterEach(() => rmSync(folder, { recursive: true }));

it("reads the files of Atrium, and no others", () => {
  writeFileSync(join(folder, "platform.yaml"), "kind: Platform\n");
  writeFileSync(join(folder, "projects/shop/project.yaml"), "kind: Project\n");
  writeFileSync(join(folder, "projects/shop/README.md"), "# Shop\n");
  writeFileSync(join(folder, "clusters/other.yaml"), "kind: ConfigMap\n");
  expect(documentsAt(folder)).toEqual(
    new Map([
      ["platform.yaml", { kind: "Platform" }],
      ["projects/shop/project.yaml", { kind: "Project" }],
    ]),
  );
});

it("does not follow a link out of the folder", () => {
  writeFileSync(join(folder, "clusters/secret.yaml"), "key: value\n");
  symlinkSync("../../clusters/secret.yaml", join(folder, "projects/shop/project.yaml"));
  expect(documentsAt(folder).get("projects/shop/project.yaml")).toBe("../../clusters/secret.yaml");
});

it("goes on when the name of one file cannot be read", () => {
  writeFileSync(join(folder, "projects/shop/project.yaml"), "kind: Project\n");
  const start = Buffer.from(join(folder, "projects/shop/"));
  writeFileSync(Buffer.concat([start, Buffer.from([0xff]), Buffer.from(".yaml")]), "kind: x\n");
  const documents = documentsAt(folder);
  expect(documents.get("projects/shop/project.yaml")).toEqual({ kind: "Project" });
  expect([...documents.values()]).toContain("Cannot read it (ENOENT)");
});

it("says that a folder is not there", () => {
  expect(() => documentsAt(join(folder, "missing"))).toThrow("no such file");
});

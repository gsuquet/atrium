import { openPretend } from "@atrium/adapters/pretend";
import {
  exampleGitHub,
  type GitHubStart,
} from "../../adapters/src/github/example-github.test-support.ts";
import { createAtrium } from "../src/atrium.ts";

export { exampleGitHub };
export const key = `github_pat_${"a".repeat(82)}`;
export const people = { [key]: { login: "sam", rights: "merge" } } as const;
export const repository = "example/projects";
export const answers = { name: "garden", audience: "me", need: "nothing", home: "no" };
export const file = (kind: string, name: string, spec: string) =>
  `apiVersion: ${kind === "Repository" ? "atrium" : "platform"}.gsuquet.com/v1alpha1
kind: ${kind}
metadata:
  name: ${name}
spec:
  ${spec}
`;
export const files: Record<string, string> = {
  "platform.yaml": file(
    "Platform",
    "platform",
    `domains: [example.com]
  first: cheapest
  limits: { projects: 100, cost: 25 }
  retiredDays: 30
  places:
    cloudflare: { name: Cloudflare, previews: true, backups: true }`,
  ),
  "types/components/web-app.yaml": file(
    "ComponentType",
    "web-app",
    `name: Web app
  hint: People open it in a browser.
  order: 1
  answers: true
  places: { cloudflare: { cost: 0 } }`,
  ),
  "people/sam.yaml": file("Person", "sam", "runsPlatform: true"),
};

export const send = (address: string, body?: object, authorization = `Bearer ${key}`) =>
  new Request(`https://atrium.example/api/v1/${address}`, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      ...(authorization ? { Authorization: authorization } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

const algorithm = {
  name: "RSASSA-PKCS1-v1_5",
  hash: "SHA-256",
  modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]),
};

export async function appSettings() {
  const pair = (await crypto.subtle.generateKey(algorithm, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const pkcs8 = (await crypto.subtle.exportKey("pkcs8", pair.privateKey)) as ArrayBuffer;
  const line = (word: string) => `-----${word} PRIVATE KEY-----`;
  const inside = new Uint8Array(pkcs8).toBase64();
  const privateKey = [line("BEGIN"), inside, line("END")].join("\n");
  const app = { id: "Iv23example", installation: "42" };
  return { app: { ...app, publicKey: pair.publicKey }, settings: { ...app, privateKey } };
}

export function start(setting: GitHubStart = {}) {
  const github = exampleGitHub({ files, people, ...setting });
  const lines: string[] = [];
  const atrium = createAtrium(
    { pretend: openPretend(), repository, version: "version-1", fetch: github.fetch },
    (line) => void lines.push(line),
  );
  const ask = (...asked: Parameters<typeof send>) => atrium(send(...asked));
  const press = async () => {
    const prepared = await ask("paths/project/prepare", { answers });
    const { seen } = (await prepared.json()) as { seen: string };
    return ask("paths/project/press", { answers, seen });
  };
  const askAt = (path: string, init?: RequestInit) =>
    atrium(new Request(`https://atrium.example${path}`, init));
  return { github, lines, ask, askAt, press };
}

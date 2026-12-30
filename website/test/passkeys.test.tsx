import type { AddedPasskey, Confirmed, Confirming, NewPasskey } from "@atrium/core";
import { flush } from "solid-js";
import { beforeEach, expect, it, vi } from "vitest";
import { atrium, find, isAt, press, pressable, see } from "./atrium.tsx";

class ExamplePublicKeyCredential {
  static parseRequestOptionsFromJSON = (options: object) => options;
  static parseCreationOptionsFromJSON = (options: object) => options;
  readonly words: string;
  constructor(words: string) {
    this.words = words;
  }
  toJSON() {
    return this.words;
  }
}

const get = vi.fn<(asked: object) => Promise<unknown>>();
const create = vi.fn<(asked: object) => Promise<unknown>>();
const proof = JSON.stringify("signed");
const made = JSON.stringify("new");
const ask = { challenge: "abc", passkeys: ["one"] };

beforeEach(() => {
  vi.stubGlobal("PublicKeyCredential", ExamplePublicKeyCredential);
  vi.stubGlobal(
    "navigator",
    Object.assign(Object.create(navigator), { credentials: { get, create } }),
  );
  get.mockReset().mockResolvedValue(new ExamplePublicKeyCredential("signed"));
  create.mockReset().mockResolvedValue(new ExamplePublicKeyCredential("new"));
});

function start(confirmed: (asked: Confirming) => Confirmed, added: AddedPasskey[] = []) {
  const started = atrium();
  const all: { addedAt: string }[] = [];
  const asked: NewPasskey[] = [];
  Object.assign(started.adapters["sign-in"], {
    confirms: async (one: Confirming) => confirmed(one),
    passkeys: {
      of: async () => [...all],
      askForNew: async (person: string) => ({ ...ask, person }),
      add: async (one: NewPasskey) => {
        asked.push(one);
        const answer = added.shift() ?? "added";
        if (answer === "added") all.push({ addedAt: "2026-12-29T12:00:00Z" });
        return answer;
      },
    },
  });
  return { ...started, asked };
}

async function retire({ visit }: ReturnType<typeof start>) {
  const root = visit("/paths/retire?what=project:shop#check");
  await see(root, "Type shop to go on");
  const input = find<HTMLInputElement>(root, "form input");
  input.value = "shop";
  input.dispatchEvent(new InputEvent("input", { bubbles: true }));
  flush();
  press(root, "Retire shop");
  return root;
}

const needsProof = ({ proof: given }: Confirming): Confirmed => (given === proof ? "yes" : { ask });

it("asks for the passkey at a risky press, then saves", async () => {
  await retire(start(needsProof));
  await isAt("/changes/1");
  expect(get).toHaveBeenCalledExactlyOnceWith({
    publicKey: {
      challenge: "abc",
      allowCredentials: [{ type: "public-key", id: "one" }],
      userVerification: "required",
    },
  });
});

it("saves nothing when the passkey is not used, and lets you press again", async () => {
  get.mockRejectedValueOnce(new DOMException("Not allowed", "NotAllowedError"));
  const root = await retire(start(needsProof));
  await see(root, "You did not confirm it", "Nothing changed.");
  press(root, "Retire shop");
  await isAt("/changes/1");
});

it("stops asking when Atrium never takes the answer", async () => {
  const root = await retire(start(() => ({ ask })));
  await see(root, "Git changed each time you confirmed");
  expect(get).toHaveBeenCalledTimes(3);
});

it("says that a passkey comes first", async () => {
  await see(await retire(start(() => "no-passkey")), "Add a passkey first");
  expect(get).not.toHaveBeenCalled();
});

it("names the press after what it does", async () => {
  const { visit, walk } = start(() => "yes");
  await walk("reach", { what: "shop.example.com", who: "nobody" });
  const root = visit("/paths/endpoint?what=storefront&name=shop.example.com&who=internet#check");
  await see(root, "Type shop.example.com to go on");
  expect(pressable(root, "Open it")).toBeDefined();
});

it("adds a first passkey, then another one with the first", async () => {
  const { visit, asked } = start(() => "yes", ["added", { ask }]);
  const root = visit("/you");
  await see(root, "You have none yet");
  press(root, "Add a passkey");
  await see(root, "1 passkey", "Added on 29 December 2026");
  press(root, "Add another passkey");
  await see(root, "2 passkeys");
  expect(asked).toMatchObject([{ made }, { made }, { made, proof }]);
  expect(create.mock.calls[0]?.[0]).toMatchObject({
    publicKey: { user: { name: "lea" }, authenticatorSelection: { userVerification: "required" } },
  });
});

it("says so when no passkey was added", async () => {
  create.mockRejectedValueOnce(new DOMException("Not allowed", "NotAllowedError"));
  const root = start(() => "yes", ["too-many"]).visit("/you");
  await see(root, "You have none yet");
  press(root, "Add a passkey");
  await see(root, "The passkey was not added", "Your browser gave none");
  press(root, "Add a passkey");
  await see(root, "You have as many as Atrium keeps.");
});

it("shows no passkeys where there are none to use", async () => {
  const root = atrium().visit("/you");
  await see(root, "What you can use");
  expect(root.textContent).not.toContain("Passkeys");
});

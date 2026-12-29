import { answered, enter, type Following, silent, unchanged } from "./look.ts";
import type { Obstacle } from "./path.ts";
import type { Adapters, NewPasskeyAsk, PasskeyAsk, Passkeys } from "./ports.ts";

export interface PasskeysSeen {
  possible: boolean;
  passkeys: readonly { addedAt: string }[];
}

export type AddAnswer =
  | { outcome: "added" }
  | { outcome: "confirm"; ask: PasskeyAsk }
  | { outcome: "refused"; obstacle: Obstacle };

const none: Obstacle = {
  title: "This Atrium has no passkeys",
  text: "It works with pretend tools, or with a key that you bring.",
};

const notAdded = (text: string): AddAnswer => ({
  outcome: "refused",
  obstacle: { title: "The passkey was not added", text },
});

async function known(
  adapters: Adapters,
  { who }: Following,
): Promise<{ passkeys: Passkeys } | { obstacle: Obstacle }> {
  if (who.agent) {
    const text = "Open Atrium yourself, and add it there.";
    return { obstacle: { title: "An agent has no passkey", text } };
  }
  const { passkeys } = adapters["sign-in"];
  if (!passkeys) return { obstacle: none };
  const entered = await enter(adapters, who);
  return "obstacle" in entered ? entered : { passkeys };
}

const noAnswer = (adapters: Adapters) => silent(adapters, unchanged, "sign-in");

export async function passkeysOf(
  adapters: Adapters,
  asked: Following,
): Promise<PasskeysSeen | Obstacle> {
  if (!adapters["sign-in"].passkeys) return { possible: false, passkeys: [] };
  const found = await known(adapters, asked);
  if ("obstacle" in found) return found.obstacle;
  const read = await answered(found.passkeys.of(asked.who.name));
  return read ? { possible: true, passkeys: read.value } : noAnswer(adapters);
}

export async function askForPasskey(
  adapters: Adapters,
  asked: Following,
): Promise<NewPasskeyAsk | Obstacle> {
  const found = await known(adapters, asked);
  if ("obstacle" in found) return found.obstacle;
  const read = await answered(found.passkeys.askForNew(asked.who.name, asked.now));
  return read ? read.value : noAnswer(adapters);
}

export async function addPasskey(
  adapters: Adapters,
  { who, now, ...given }: Following & { made: string; proof?: string },
): Promise<AddAnswer> {
  const found = await known(adapters, { who, now });
  if ("obstacle" in found) return { outcome: "refused", obstacle: found.obstacle };
  const added = await answered(found.passkeys.add({ person: who.name, now, ...given }));
  if (!added) return { outcome: "refused", obstacle: noAnswer(adapters) };
  if (added.value === "added") return { outcome: "added" };
  if (added.value === "too-many") return notAdded("You have as many as Atrium keeps.");
  if (added.value === "no") {
    return notAdded("Try again. When you have one already, confirm with that one.");
  }
  return { outcome: "confirm", ask: added.value.ask };
}

import { type Obstacle, ok } from "./path.ts";
import { askPlatform } from "./path-common.ts";
import { cents, euros } from "./words.ts";
import type { Check, World } from "./world.ts";

export interface Costs {
  check: Check;
  obstacle?: Obstacle;
}

const bad = (text: string): Check => ({ state: "bad", text });

export function costsOf(world: World, owner: string, added: number): Costs {
  if (added === 0) return { check: ok("It costs nothing more") };
  const mine = owner === world.who;
  const whose = "All your projects";
  const limits = world.limitsOf(owner);
  const before = world.spent(owner);
  const after = cents(before + added);
  const missing = world.uncounted(owner);
  if (missing && limits) {
    const title = `${mine ? "Your costs" : `The costs of ${owner}`} cannot be counted`;
    return {
      check: bad(title),
      obstacle: {
        title,
        text: `${missing} Correct it in Git, or ${askPlatform}.`,
      },
    };
  }
  if (!limits) {
    const text =
      mine && !missing
        ? `${whose}: ${euros(after)} a month, was ${euros(before)}`
        : `${mine ? "You have" : `${owner} has`} no limit`;
    return { check: ok(text) };
  }
  const above = after > limits.cost;
  const mineText = `${whose}: ${euros(before)} a month now, ${euros(after)} after. The limit is ${euros(limits.cost)}`;
  const text = mine ? mineText : `It is ${above ? "above" : "within"} the limit of ${owner}`;
  if (!above) return { check: ok(text) };
  return {
    check: bad(text),
    obstacle: {
      title: `This is above ${mine ? "your limit" : `the limit of ${owner}`}`,
      text: `${mine ? "Ask" : `${owner} can ask`} the people who run the platform for a higher limit.`,
    },
  };
}

export function projectsObstacle(world: World, owner: string): Obstacle | undefined {
  const limits = world.limitsOf(owner);
  const has = world.owned(owner);
  if (!limits) return undefined;
  if (world.unowned) {
    return {
      title: "Your projects cannot be counted",
      text: `The file of a project has a mistake, and Atrium cannot tell whose it is. If it is yours, correct it in Git, or ${askPlatform}.`,
    };
  }
  if (has < limits.projects) return undefined;
  return {
    title: "You have reached your limit",
    text: `You can have ${limits.projects}, and you have ${has}. Retire one, or ${askPlatform} for more.`,
  };
}

export function wayBackFault(
  world: World,
  owner: string,
  { cost, projects }: { cost: number; projects: number },
): string | undefined {
  const limits = world.limitsOf(owner);
  const missing = world.uncounted(owner);
  if (!limits || (cost === 0 && projects === 0)) return undefined;
  if (missing && (cost > 0 || world.unowned))
    return `You can bring it back only once this is corrected: ${missing}`;
  const above =
    (cost > 0 && cents(world.spent(owner)) > limits.cost) ||
    (projects > 0 && world.owned(owner) > limits.projects);
  const who = owner === world.who ? "you are" : `${owner} is`;
  return above ? `You can bring it back only once ${who} within the limit again.` : undefined;
}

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
  if (missing) {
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
    const text = mine
      ? `${whose}: ${euros(after)} a month, was ${euros(before)}`
      : `${owner} has no limit`;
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
  if (!limits || has < limits.projects) return undefined;
  return {
    title: "You have reached your limit",
    text: `You can have ${limits.projects}, and you have ${has}. Retire one, or ${askPlatform} for more.`,
  };
}

export function aboveLimits(world: World, owner: string): boolean {
  const limits = world.limitsOf(owner);
  return (
    limits !== undefined &&
    (world.spent(owner) > limits.cost || world.owned(owner) > limits.projects)
  );
}

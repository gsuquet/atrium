import {
  type Adapters,
  type Answers,
  addPasskey,
  askForPasskey,
  bell,
  follow,
  isObstacle,
  isPath,
  lastChanges,
  me,
  notices,
  type Obstacle,
  passkeysOf,
  pathsFor,
  platform,
  prepare,
  press,
  projects,
  runs,
  status,
  type Who,
} from "@atrium/core";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";

export interface Visit {
  adapters: Adapters;
  who: Who;
}

export type Open = (request: Request) => Visit | undefined | Promise<Visit | undefined>;

const stop = (c: Context, obstacle: Obstacle) => c.json({ obstacle }, obstacle.silent ? 503 : 409);

const answer = (c: Context, found: object) =>
  isObstacle(found) ? stop(c, found) : c.json(found, 200);

const isAnswers = (value: unknown): value is Answers =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isOptionalText = (value: unknown): value is string | undefined =>
  value === undefined || typeof value === "string";

async function bodyOf(c: Context): Promise<Record<string, unknown> | undefined> {
  const body: unknown = await c.req.json().catch(() => undefined);
  return isAnswers(body) ? body : undefined;
}

export function createApp(open: Open) {
  const app = new Hono<{ Variables: Visit & { now: string } }>();

  app.use("/api/*", async (c, next) => {
    const visit = await open(c.req.raw);
    if (!visit) return c.json({ error: "Sign in first" }, 401);
    c.set("adapters", visit.adapters);
    c.set("who", visit.who);
    c.set("now", new Date().toISOString());
    await next();
    c.header("Cache-Control", "no-store");
  });

  app.use(
    "/api/v1/*",
    bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ error: "Send less" }, 413) }),
    async (c, next) => {
      const type = c.req.header("Content-Type")?.split(";")[0]?.trim().toLowerCase();
      if (c.req.method === "POST" && type !== "application/json") {
        return c.json({ error: "Send JSON" }, 415);
      }
      await next();
    },
  );

  app.get("/api/v1/status", async (c) => {
    const found = await status(c.var.adapters, c.var);
    return answer(c, isObstacle(found) ? found : { ports: found });
  });
  app.get("/api/v1/me", async (c) => answer(c, await me(c.var.adapters, c.var)));
  app.get("/api/v1/projects", async (c) => answer(c, await projects(c.var.adapters, c.var)));
  app.get("/api/v1/platform", async (c) => answer(c, await platform(c.var.adapters, c.var)));
  app.get("/api/v1/paths", async (c) => answer(c, await pathsFor(c.var.adapters, c.var)));

  app.get("/api/v1/changes", async (c) => {
    const { adapters, who, now } = c.var;
    return answer(c, await runs(adapters, { who, now, last: lastChanges }));
  });

  app.get("/api/v1/changes/:id", async (c) => {
    const { adapters, who, now } = c.var;
    const found = await follow(adapters, { who, now, id: c.req.param("id") });
    return found ? answer(c, found) : c.json({ error: "No such change" }, 404);
  });

  app.get("/api/v1/notices", async (c) => {
    const { adapters, who, now } = c.var;
    const found = await notices(adapters, { who, now, last: lastChanges });
    return answer(c, isObstacle(found) ? found : bell(found, c.req.queries("muted") ?? []));
  });

  app.post("/api/v1/paths/:path/prepare", async (c) => {
    const { adapters, who, now } = c.var;
    const path = c.req.param("path");
    if (!isPath(path)) return c.json({ error: "No such path" }, 404);
    const body = await bodyOf(c);
    if (!isAnswers(body?.answers)) return c.json({ error: "Send the answers" }, 400);
    const found = await prepare(adapters, { who, now, path, answers: body.answers });
    return found.state === "blocked" && found.obstacle.silent
      ? stop(c, found.obstacle)
      : c.json(found);
  });

  app.post("/api/v1/paths/:path/press", async (c) => {
    const { adapters, who, now } = c.var;
    const path = c.req.param("path");
    if (!isPath(path)) return c.json({ error: "No such path" }, 404);
    const { answers, seen, typed, proof } = (await bodyOf(c)) ?? {};
    if (
      !isAnswers(answers) ||
      typeof seen !== "string" ||
      !isOptionalText(typed) ||
      !isOptionalText(proof)
    ) {
      return c.json({ error: "Send the answers and what you saw" }, 400);
    }
    const pressed = {
      ...{ who, now, path, answers, seen },
      ...(typed === undefined ? {} : { typed }),
      ...(proof === undefined ? {} : { proof }),
    };
    return c.json(await press(adapters, pressed));
  });

  app.get("/api/v1/passkeys", async (c) => answer(c, await passkeysOf(c.var.adapters, c.var)));

  app.post("/api/v1/passkeys/ask", async (c) =>
    answer(c, await askForPasskey(c.var.adapters, c.var)),
  );

  app.post("/api/v1/passkeys", async (c) => {
    const { adapters, who, now } = c.var;
    const { made, proof } = (await bodyOf(c)) ?? {};
    if (typeof made !== "string" || !isOptionalText(proof)) {
      return c.json({ error: "Send the new passkey" }, 400);
    }
    const asked = { who, now, made };
    return c.json(await addPasskey(adapters, proof === undefined ? asked : { ...asked, proof }));
  });

  app.all("/api/*", (c) => c.json({ error: "No such address" }, 404));

  return app;
}

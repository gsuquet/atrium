import { createPasskeys, type Passkey } from "@atrium/adapters/passkeys";
import { openPretend } from "@atrium/adapters/pretend";
import { serve } from "@hono/node-server";
import { createApp } from "../api/src/app.ts";
import { withWebsite } from "../api/src/website.ts";

const passkeys: Passkey[] = [];
const kept = {
  of: async () => passkeys,
  add: async (_: string, passkey: Passkey) => passkeys.push(passkey) > 0,
};
const pretend = openPretend("sam");

const app = createApp((request) => {
  const { adapters, who } = pretend();
  const { origin } = new URL(request.url);
  const signIn = {
    ...adapters["sign-in"],
    ...createPasskeys(kept, origin, "a secret for the checks"),
  };
  return { adapters: { ...adapters, "sign-in": signIn }, who };
});
const site = withWebsite((request) => app.fetch(request), "website/dist");

serve({ fetch: site.fetch, port: Number(process.env.PORT) });

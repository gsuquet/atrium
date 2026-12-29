import { readFileSync } from "node:fs";
import type axe from "axe-core";
import { connect, type Page } from "puppeteer-core";
import { openChrome, serveContainer, serveWithPasskeys, serveWorker } from "./browser.ts";
import { pages } from "./pages.ts";

declare global {
  interface Window {
    axe: typeof axe;
  }
}

const axeSource = readFileSync("node_modules/axe-core/axe.min.js", "utf8");
const looks = ["light", "dark"] as const;
const phone = { width: 390, height: 844 };
const smallest = { width: 320, height: 640 };
const laptop = { width: 1280, height: 800 };

const same = (what: string, found: unknown, expected: unknown) => {
  if (found !== expected) throw new Error(`${what} is ${found}, not ${expected}`);
};

const heading = (page: Page, words: string) =>
  page.waitForFunction(
    (expected) => document.querySelector("h1")?.textContent?.startsWith(expected),
    {},
    words,
  );

const says = (page: Page, words: string) =>
  page.waitForFunction((expected) => document.body.textContent?.includes(expected), {}, words);

const hasControl = (page: Page, name: string) =>
  page.waitForFunction(
    (expected) =>
      [...document.querySelectorAll("a, button, input, summary")].some((element) => {
        const label = element instanceof HTMLInputElement ? element.labels?.[0] : element;
        return label?.textContent?.trim().startsWith(expected);
      }),
    {},
    name,
  );

async function tabTo(page: Page, name: string) {
  await hasControl(page, name);
  for (let presses = 0; presses < 60; presses++) {
    await page.keyboard.press("Tab");
    const focused = await page.evaluate(() => {
      const { activeElement: element } = document;
      const label = element instanceof HTMLInputElement ? element.labels?.[0] : element;
      return label?.textContent?.trim();
    });
    if (focused?.startsWith(name)) return;
  }
  throw new Error(`Tab never comes to "${name}"`);
}

async function faultsOf(page: Page) {
  await page.evaluate(axeSource);
  const { violations } = await page.evaluate(() => window.axe.run());
  return violations.map(({ id, nodes }) => `${id} on ${nodes[0]?.target}`);
}

async function everyPage(page: Page, address: string) {
  for (const { address: path, heading: words } of pages) {
    await page.goto(address + path);
    await heading(page, words);
    for (const look of looks) {
      await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: look }]);
      for (const size of [phone, laptop]) {
        await page.setViewport(size);
        same(`What axe finds on ${path}`, (await faultsOf(page)).join(", "), "");
      }
    }
    await page.setViewport(smallest);
    const overflow = await page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement;
      return scrollWidth - clientWidth;
    });
    same(`What sticks out of ${path}, in pixels`, overflow, 0);
  }
}

async function startAProject(page: Page, address: string) {
  await page.setViewport(phone);
  await page.goto(`${address}/paths/project`);
  await heading(page, "Start a project");
  await tabTo(page, "Name");
  await page.keyboard.type("garden");
  await page.keyboard.press("Enter");
  await heading(page, "Start a project called garden");
  await tabTo(page, "Start it");
  await page.keyboard.press("Enter");
  await says(page, "garden is ready");
}

async function checkAndTypeGarden(page: Page) {
  await tabTo(page, "Check it");
  await page.keyboard.press("Enter");
  await says(page, "Type garden to go on");
  await tabTo(page, "Type garden to go on");
  await page.keyboard.type("garden");
}

async function retireIt(page: Page, address: string) {
  await page.goto(`${address}/projects/garden/settings`);
  await heading(page, "Settings of garden");
  await tabTo(page, "Retire this project");
  await page.keyboard.press("Enter");
  await tabTo(page, "Retire garden");
  await page.keyboard.press("Enter");
  await checkAndTypeGarden(page);
  await tabTo(page, "Retire garden");
  await page.keyboard.press("Enter");
  await says(page, "Bring it back");
}

async function chooseTheLook(page: Page, address: string) {
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
  await page.goto(`${address}/you`);
  await heading(page, "You");
  const light = await background();
  await tabTo(page, "Dark");
  await page.keyboard.press("Enter");
  if ((await background()) === light) throw new Error("Dark stays light");
}

async function confirmWithAPasskey(page: Page, address: string) {
  const device = await page.createCDPSession();
  await device.send("WebAuthn.enable");
  const { authenticatorId } = await device.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await startAProject(page, address);
  await page.goto(`${address}/paths/retire?what=project:garden`);
  await checkAndTypeGarden(page);
  await tabTo(page, "Retire garden");
  await page.keyboard.press("Enter");
  await says(page, "Add a passkey first");
  await page.goto(`${address}/you`);
  await tabTo(page, "Passkeys");
  await page.keyboard.press("Enter");
  same("What axe finds on the passkeys", (await faultsOf(page)).join(", "), "");
  await tabTo(page, "Add a passkey");
  await page.keyboard.press("Enter");
  await says(page, "Add another passkey");
  await page.goto(`${address}/paths/retire?what=project:garden`);
  await checkAndTypeGarden(page);
  await device.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: false });
  await tabTo(page, "Retire garden");
  await page.keyboard.press("Enter");
  await says(page, "You did not confirm it");
  await device.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: true });
  await tabTo(page, "Retire garden");
  await page.keyboard.press("Enter");
  await says(page, "Bring it back");
}

const journeys = { everyPage, startAProject, retireIt, chooseTheLook };
const entries = {
  container: { serve: serveContainer, journeys },
  worker: { serve: serveWorker, journeys },
  passkeys: { serve: serveWithPasskeys, journeys: { confirmWithAPasskey } },
};

let failed = false;
const chrome = await openChrome();
try {
  for (const [index, [name, { serve, journeys: walks }]] of Object.entries(entries).entries()) {
    const atrium = await serve(8790 + index);
    const browser = await connect({ browserURL: `http://localhost:${chrome.port}` });
    try {
      const context = await browser.createBrowserContext();
      const page = await context.newPage();
      page.setDefaultTimeout(15_000);
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(`${error}`));
      page.on("console", (message) => {
        if (["error", "warn"].includes(message.type())) problems.push(message.text());
      });
      for (const [journey, walk] of Object.entries(walks)) {
        const problem = await walk(page, atrium.address).then(
          () => problems.splice(0).join(", "),
          (error: Error) => `${error.message} (at ${page.url()})`,
        );
        failed ||= problem !== "";
        console.log(
          `${problem ? "FAILED" : "ok"}  ${name}, ${journey}${problem && `: ${problem}`}`,
        );
      }
      await context.close();
    } finally {
      await browser.disconnect();
      atrium.stop();
    }
  }
} finally {
  chrome.kill();
}

process.exitCode = failed ? 1 : 0;

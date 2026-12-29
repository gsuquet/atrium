import { flush } from "solid-js";
import { expect, it, vi } from "vitest";
import { routeFor } from "../src/routes.ts";
import { loadNewRelease, loadQuietly } from "../src/shell/newRelease.ts";
import { hour } from "../src/words.ts";
import { atrium, find, isAt, press, pressable, see, texts } from "./atrium.tsx";

const opened = (root: HTMLElement, title: string) =>
  vi.waitFor(() => expect(find(root, "h1").textContent).toBe(title));

it("opens another page without loading the website again, and names it", async () => {
  const root = atrium().visit("/");
  await see(root, "Home");
  press(root, "Projects");
  await isAt("/projects");
  await vi.waitFor(() => {
    expect(document.activeElement?.tagName).toBe("H1");
    expect(document.title).toBe("Projects, Atrium");
  });
  expect(find(root, "[aria-current=page]").textContent).toBe("Projects");
  history.back();
  await vi.waitFor(() => expect(document.title).toContain("Atrium"));
  await isAt("/");
});

it("shows the platform only to who runs it", async () => {
  const sections = (root: HTMLElement) => texts(root, "nav a");
  const lea = atrium().visit("/");
  await see(lea, "L");
  expect(sections(lea)).not.toContain("Platform");
  const sam = atrium({ person: "sam" }).visit("/");
  await vi.waitFor(() => expect(sections(sam)).toContain("Platform"));
});

it("says so when nothing is at an address", async () => {
  await see(atrium().visit("/nowhere"), "Nothing here");
  await see(atrium().visit("/projects/%E0%A4%A"), "Nothing here");
});

it("says why a person cannot come in", async () => {
  const root = atrium({ person: "nobody" }).visit("/projects");
  await see(root, "nobody has no access yet");
});

it("says so when Atrium does not answer, and tries again when asked", async () => {
  const { visit, connection } = atrium();
  connection.works = false;
  const root = visit("/projects");
  await see(root, "Atrium does not answer");
  expect(root.textContent).not.toContain("Nothing of yours changed");
  connection.works = true;
  press(root, "Try again");
  await opened(root, "Projects");
  await vi.waitFor(() => expect(document.activeElement).toBe(find(root, "h1")));
});

it("keeps what it read when the connection is lost, and says so", async () => {
  const { visit, connection } = atrium();
  const root = visit("/projects");
  await see(root, "Projects", "L");
  await vi.waitFor(() => expect(find(root, ".you").textContent).toBe("L"));
  connection.works = false;
  dispatchEvent(new Event("online"));
  await see(root, "Atrium does not answer", "This is how it was at");
  expect(root.textContent).not.toContain("offline");
  expect(root.textContent).not.toContain("start it later");
  expect(find(root, "h1").textContent).toBe("Projects");
  connection.works = true;
  dispatchEvent(new Event("online"));
  await vi.waitFor(() => expect(root.textContent).not.toContain("This is how it was at"));
});

it("goes to the content without leaving the address", async () => {
  const root = atrium().visit("/paths/project?name=garden#check");
  await opened(root, "Start a project called garden");
  press(root, "Go to the content");
  expect(document.activeElement).toBe(find(root, "main"));
  expect(location.hash).toBe("#check");
  expect(find(root, "h1").textContent).toBe("Start a project called garden");
});

it("shows the logo for the look you chose", async () => {
  const root = atrium().visit("/you");
  await opened(root, "You");
  const darkWhen = () => find(root, ".brand source").getAttribute("media");
  expect(darkWhen()).toBe("(prefers-color-scheme: dark)");
  press(root, "Dark");
  expect(darkWhen()).toBe("all");
  expect(document.documentElement.style.colorScheme).toBe("dark");
  press(root, "Light");
  expect(darkWhen()).toBe("not all");
});

it("says that the platform is not for who does not run it", async () => {
  const root = atrium().visit("/platform");
  await see(root, "This page is not for you", "You do not run the platform");
  expect(root.textContent).not.toContain("Try again");
  expect(pressable(find(root, "main"), "Go to Home").getAttribute("href")).toBe("/");
});

it("tells the sign-in service that a program asks, so that it answers and does not redirect", async () => {
  const root = atrium().visit("/");
  await see(root, "shop");
  for (const [, init] of vi.mocked(fetch).mock.calls) {
    expect(new Headers(init?.headers).get("X-Requested-With")).toBe("XMLHttpRequest");
  }
});

it("says so when you are not signed in", async () => {
  const { visit } = atrium();
  const root = visit("/projects");
  await opened(root, "Projects");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 401 })),
  );
  dispatchEvent(new Event("online"));
  await see(root, "You are not signed in", "Load the page again");
  expect(root.textContent).not.toContain("Atrium does not answer");
});

it("leaves the focus where the person went while a page was slow", async () => {
  const { visit, api } = atrium({ person: "sam" });
  const root = visit("/projects");
  await vi.waitFor(() => pressable(root, "Platform"));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (asked: string) => {
      if (asked.endsWith("/platform")) await new Promise((resolve) => setTimeout(resolve, 150));
      return api.request(asked);
    }),
  );
  press(root, "Platform");
  find(root, ".you").focus();
  await vi.waitFor(() => find(root, "[role=tablist]"));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(document.activeElement).toBe(find(root, ".you"));
});

it("leaves a link to the browser when it is opened somewhere else", async () => {
  const root = atrium().visit("/projects");
  await opened(root, "Projects");
  for (const held of ["ctrlKey", "metaKey", "shiftKey"]) {
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, [held]: true });
    const isLeft = vi.fn();
    const stop = (event: Event) => {
      isLeft(event.defaultPrevented);
      event.preventDefault();
    };
    addEventListener("click", stop, { once: true });
    pressable(root, "Paths").dispatchEvent(click);
    flush();
    expect(isLeft).toHaveBeenCalledWith(false);
    expect(location.pathname).toBe("/projects");
  }
});

it("names each tab of a page in the title of the browser", async () => {
  const { visit } = atrium();
  await opened(visit("/projects/shop/cost"), "shop");
  expect(document.title).toMatch(/^Cost\b.* shop, Atrium$/);
});

const failing = (
  api: ReturnType<typeof atrium>["api"],
  word: string,
  answer = () => new Response(null, { status: 500 }),
) =>
  vi.mocked(fetch).mockImplementation(async (address, init) => {
    if (`${address}`.endsWith(word)) return answer();
    return api.request(`${address}`, init);
  });

it("keeps the page when Git does not answer once, and says how old it is", async () => {
  const { visit, adapters } = atrium();
  const root = visit("/projects");
  await see(root, "shop", "blog");
  const read = adapters.code.read;
  adapters.code.read = () => Promise.reject(new Error("No answer"));
  dispatchEvent(new Event("online"));
  await see(root, "This is how it was at");
  expect(find(root, "h1").textContent).toBe("Projects");
  adapters.code.read = read;
  dispatchEvent(new Event("online"));
  await vi.waitFor(() => expect(root.textContent).not.toContain("This is how it was at"));
});

it("says which tool does not answer when it never did", async () => {
  const { visit, adapters } = atrium();
  adapters.code.read = () => Promise.reject(new Error("No answer"));
  const root = visit("/projects");
  await see(root, "pretend does not answer", "Nothing changed. Try again in a moment.");
});

it("says how old the page is also when only one part of it cannot be read", async () => {
  const { visit, api } = atrium();
  const root = visit("/projects");
  await see(root, "shop", "blog");
  await vi.waitFor(() => find(root, ".bell"));
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 3 * 3_600_000 });
  const old = hour(new Date(Date.now() - 3 * 3_600_000).toISOString());
  failing(api, "/projects");
  for (let time = 0; time < 2; time += 1) {
    dispatchEvent(new Event("online"));
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(root.textContent).toContain(`This is how it was at ${old}`);
  }
  vi.useRealTimers();
  failing(api, "/nothing");
  dispatchEvent(new Event("online"));
  await vi.waitFor(() => expect(root.textContent).not.toContain("This is how it was at"));
});

it.each(["/notices", "/changes"])(
  "keeps the way to You, and says what is true, when only %s cannot be read",
  async (word) => {
    const { visit, api } = atrium();
    const request = api.request.bind(api);
    const fails = vi
      .spyOn(api, "request")
      .mockImplementation((asked, init) =>
        `${asked}`.endsWith(word) ? new Response(null, { status: 500 }) : request(asked, init),
      );
    const root = visit("/projects");
    await vi.waitFor(() => expect(find(root, ".you").textContent).toBe("L"));
    press(root, "Home");
    await see(root, "Not everything could be read");
    expect(root.textContent).not.toContain("Nothing could be read");
    expect(texts(root, ".bell")).toHaveLength(word === "/changes" ? 1 : 0);
    fails.mockRestore();
    dispatchEvent(new Event("online"));
    await vi.waitFor(() => find(root, ".bell"));
  },
);

it("follows a link to the check of the page it is on", async () => {
  const root = atrium().visit("/paths/project?name=garden");
  await opened(root, "Start a project");
  const link = document.createElement("a");
  link.href = "/paths/project?name=garden#check";
  root.append(link);
  link.click();
  await opened(root, "Start a project called garden");
});

const isAnswered = (works: boolean) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      if (!works) throw new Error("Lost");
      return new Response();
    }),
  );
const cannotOpen = (payload = new Error("Gone")) =>
  dispatchEvent(Object.assign(new Event("vite:preloadError"), { payload }));

it("loads the page again when a new release took its files away, once", async () => {
  sessionStorage.clear();
  isAnswered(true);
  const reload = vi.fn();
  const stop = loadNewRelease(reload);
  cannotOpen();
  await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  cannotOpen();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(reload).toHaveBeenCalledTimes(1);
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 3_600_000 });
  cannotOpen();
  await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(2));
  vi.useRealTimers();
  stop();
});

it("keeps the page when its file is missing because the connection is lost", async () => {
  sessionStorage.clear();
  isAnswered(false);
  const reload = vi.fn();
  const stop = loadNewRelease(reload);
  cannotOpen();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(reload).not.toHaveBeenCalled();
  stop();
});

const missing = async () => {
  const gone = new Error("Gone");
  cannotOpen(gone);
  throw gone;
};

const aWhile = (milliseconds = 20) => new Promise((resolve) => setTimeout(resolve, milliseconds));

it("loads the page again only for a missing file that somebody asked for", async () => {
  sessionStorage.clear();
  isAnswered(true);
  const reload = vi.fn();
  const stop = loadNewRelease(reload);
  loadQuietly(missing, () => false);
  await aWhile();
  expect(reload).not.toHaveBeenCalled();
  loadQuietly(missing, () => true);
  await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  stop();
});

const usualPages = () =>
  ["/", "/projects/shop"].map((address) => {
    const page = routeFor(address)?.page;
    if (!page?.preload) throw new Error(`${address} is not a page of its own`);
    return vi.spyOn(page as Required<typeof page>, "preload").mockResolvedValue(undefined);
  });

it("gets the home page and a project ready, once Atrium answers", async () => {
  const usual = usualPages();
  const { visit, connection } = atrium();
  connection.works = false;
  const root = visit("/activity");
  await see(root, "Atrium does not answer");
  await aWhile(1200);
  for (const load of usual) expect(load).not.toHaveBeenCalled();
  connection.works = true;
  press(root, "Try again");
  await opened(root, "Activity");
  for (const load of usual) {
    await vi.waitFor(() => expect(load).toHaveBeenCalled(), { timeout: 3000 });
    load.mockRestore();
  }
});

it("gets them ready when the connection is back", async () => {
  const usual = usualPages();
  await opened(atrium().visit("/activity"), "Activity");
  for (const load of usual) expect(load).not.toHaveBeenCalled();
  dispatchEvent(new Event("online"));
  for (const load of usual) {
    expect(load).toHaveBeenCalledTimes(1);
    load.mockRestore();
  }
});

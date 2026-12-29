import { flush } from "solid-js";
import { expect, it, vi } from "vitest";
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

import type { Document } from "@atrium/core";
import { flush } from "solid-js";
import { expect, it, vi } from "vitest";
import { atrium, find, isAt, key, press, pressable, see, texts } from "./atrium.tsx";

const heading = (root: HTMLElement) => find(root, "h1").textContent;
const titled = (root: HTMLElement, title: string) =>
  vi.waitFor(() => expect(heading(root)).toBe(title));
const field = (root: HTMLElement, label: string) => {
  const found = [...root.querySelectorAll("label")].find((one) => one.textContent === label);
  const input = found?.control;
  if (!(input instanceof HTMLInputElement)) throw new Error(`No field is called ${label}`);
  return input;
};
const type = (root: HTMLElement, label: string, value: string) => {
  const input = field(root, label);
  input.focus();
  input.value = value;
  input.dispatchEvent(new InputEvent("input", { bubbles: true }));
  flush();
};
const choose = (root: HTMLElement, value: string) => {
  find(root, `input[value="${value}"]`).click();
  flush();
};
const change = (root: HTMLElement, question: string) => press(root, `Change ${question}`);
const asked = (word: string) =>
  vi.mocked(fetch).mock.calls.filter(([address]) => `${address}`.endsWith(word));

const small: Record<string, Document> = {
  "platform.yaml": {
    domains: ["example.com"],
    first: "cheapest",
    limits: { projects: 2, cost: 5 },
    "retired-days": 30,
    "not-retired": [],
    places: {
      cloud: { name: "The cloud", previews: true, backups: true, offers: { "web-app": 9 } },
    },
  },
  "people/ana.yaml": {},
  "people/lea.yaml": {},
  "projects/shop/project.yaml": {
    owner: "lea",
    members: { ana: "look" },
    privacy: "public",
    runs: "cloud",
  },
};

it("starts a first project, from the first question to the end", async () => {
  const root = atrium({ person: "ana" }).visit("/paths/project");
  await see(root, "Start a project", "Already chosen for you", "People I choose");
  expect(root.textContent).toContain("An empty project, ready for its first component.");
  expect(root.textContent).not.toContain("Write a name");
  type(root, "Name", "garden");
  await isAt("/paths/project?name=garden");
  press(root, "Check it");
  await titled(root, "Start a project called garden");
  await see(root, "What changes", "The name is free", "Cloudflare");
  expect(document.activeElement).toBe(find(root, "h1"));
  press(root, "Start it");
  await isAt("/changes/1");
  await see(root, "garden is ready", "Open garden");
});

it("says what is wrong once you answered, and keeps the focus while you type", async () => {
  const root = atrium().visit("/paths/project");
  await see(root, "Name");
  type(root, "Name", "My Photos!!");
  await see(root, "Try my-photos.");
  expect(document.activeElement).toBe(field(root, "Name"));
  expect(field(root, "Name").value).toBe("My Photos!!");
  type(root, "Name", "shop");
  await see(root, "shop exists already.");
});

it("shows every mistake when you ask for the check, and goes to the first", async () => {
  const root = atrium().visit("/paths/component?name=gift-cards");
  await see(root, "Address of the repository");
  expect(root.textContent).not.toContain("Paste the address");
  press(root, "Check it");
  await see(root, "Paste the address of the repository.");
  expect(document.activeElement).toBe(field(root, "Address of the repository"));
  expect(heading(root)).toBe("Add a component");
});

it("goes to the check with Enter, with what was typed last", async () => {
  const root = atrium().visit("/paths/project");
  await see(root, "Name");
  type(root, "Name", "guard");
  type(root, "Name", "garden");
  key("Enter");
  await titled(root, "Start a project called garden");
});

it("adds a web app with a database, and changes what was chosen", async () => {
  const root = atrium().visit("/paths/component");
  await see(root, "What does it store?");
  type(root, "Name", "gift-cards");
  type(root, "Address of the repository", "code.example.com/lea/gift-cards");
  change(root, "What does it store?");
  expect(document.activeElement).toBe(find(root, 'input[value="Nothing"]'));
  choose(root, "A database");
  await see(root, "Made and connected with it.");
  press(root, "Check it");
  await titled(root, "Add a web app called gift-cards to shop");
  await see(root, "gift-cards-db, 1 GB. Backed up every night");
  press(root, "Add it");
  await see(root, "gift-cards is live");
});

it("runs where you choose, and says why another place is not possible", async () => {
  const root = atrium().visit("/paths/project?name=garden");
  await see(root, "Atrium suggests", "These work too");
  const google = [...root.querySelectorAll("button")].find(({ textContent }) =>
    textContent?.startsWith("Google Cloud"),
  );
  google?.click();
  flush();
  await isAt("/paths/project?name=garden&place=google-cloud");
  await see(root, "You chose");
  change(root, "Keep everything at home?");
  choose(root, "Yes");
  await see(root, "Not possible", "Google Cloud. It would leave your home");
});

it("forgets an answer that an earlier answer makes useless", async () => {
  const root = atrium().visit("/paths/project?name=garden&need=project&with=shop");
  await see(root, "Which project?");
  choose(root, "No");
  await isAt("/paths/project?name=garden&need=nothing");
  await vi.waitFor(() => expect(root.textContent).not.toContain("Which project?"));
  expect(root.textContent).not.toContain("does not need");
  press(root, "Check it");
  await titled(root, "Start a project called garden");
});

it("comes back to the answers with the back button", async () => {
  const root = atrium().visit("/paths/project?name=garden");
  await see(root, "Name");
  press(root, "Check it");
  await titled(root, "Start a project called garden");
  history.back();
  await titled(root, "Start a project");
  expect(field(root, "Name").value).toBe("garden");
  press(root, "Check it");
  await titled(root, "Start a project called garden");
  press(root, "Change something");
  await titled(root, "Start a project");
  expect(field(root, "Name").value).toBe("garden");
});

it("opens the check again from its address, and does not go back to the press after it", async () => {
  const root = atrium().visit("/paths/project?name=garden");
  await see(root, "Name");
  press(root, "Check it");
  await titled(root, "Start a project called garden");
  expect(location.hash).toBe("#check");
  press(root, "Start it");
  await isAt("/changes/1");
  history.back();
  await isAt("/paths/project?name=garden");
  await titled(root, "Start a project");
  await see(root, "garden exists already.");
});

it("retires only with the typed name", async () => {
  const root = atrium().visit("/paths/retire?what=project:shop#check");
  await titled(root, "Retire the project shop");
  await see(root, "Be careful.", "shop.example.com stops for everyone on the internet.");
  press(root, "Retire shop");
  await see(root, "Type the name first");
  type(root, "Type shop to go on", "shop");
  press(root, "Retire shop");
  await isAt("/changes/1");
  await see(root, "shop is retired", "Bring it back");
});

it("shows the new check when something changed in the meantime", async () => {
  const { visit, walk } = atrium();
  const root = visit("/paths/retire?what=project:shop#check");
  await titled(root, "Retire the project shop");
  await walk("retire", { what: "mailer" });
  type(root, "Type shop to go on", "shop");
  press(root, "Retire shop");
  await see(root, "Something changed since you looked. Nothing of yours was saved.");
  await vi.waitFor(() => expect(texts(root, "dd")[0]).not.toContain("mailer"));
  expect(root.contains(document.activeElement)).toBe(true);
  press(root, "Retire shop");
  await see(root, "shop is retired");
});

it("comes back to the answers when one is not possible any more", async () => {
  const { visit, walk } = atrium();
  const root = visit("/paths/project?name=garden#check");
  await titled(root, "Start a project called garden");
  await walk("project", { name: "garden" });
  press(root, "Start it");
  await titled(root, "Start a project");
  await see(root, "Something changed since you looked.", "garden exists already.");
  type(root, "Name", "gardens");
  await vi.waitFor(() => expect(root.textContent).not.toContain("Something changed"));
  expect(heading(root)).toBe("Start a project");
});

it("presses once, also when it is pressed twice", async () => {
  const root = atrium().visit("/paths/project?name=garden#check");
  await titled(root, "Start a project called garden");
  const button = pressable(root, "Start it");
  button.click();
  button.click();
  await isAt("/changes/1");
  expect(asked("/press")).toHaveLength(1);
});

it("says that it may be saved when the connection is lost at the press", async () => {
  const { visit, connection } = atrium();
  const root = visit("/paths/project?name=garden#check");
  await titled(root, "Start a project called garden");
  connection.works = false;
  press(root, "Start it");
  await see(root, "It may be saved already.");
  expect(pressable(root, "Look in Activity").getAttribute("href")).toBe("/activity");
  connection.works = true;
  press(root, "Start it");
  await isAt("/changes/1");
});

it("keeps what was typed when the connection is lost", async () => {
  const { visit, connection } = atrium();
  const root = visit("/paths/project");
  await see(root, "Name");
  connection.works = false;
  type(root, "Name", "garden");
  await see(root, "Atrium does not answer. Your answers are kept.");
  expect(field(root, "Name").value).toBe("garden");
  connection.works = true;
  press(root, "Check it");
  await titled(root, "Start a project called garden");
});

it("says why there is no way back before the press", async () => {
  const connect = "/paths/resource?what=database&how=shop-db&use[]=mailer#check";
  await see(atrium().visit(connect), "What changes", "Atrium cannot disconnect it yet.");
});

it("stops above the limit, and keeps the answers", async () => {
  const root = atrium({ person: "lea", documents: small, versions: {} }).visit(
    "/paths/component?name=blog&source=code.example.com/lea/blog",
  );
  await see(root, "Name");
  press(root, "Check it");
  await see(root, "This is above your limit", "What changes");
  expect(() => pressable(root, "Add it")).toThrow();
  press(root, "Change something");
  await titled(root, "Add a component");
  expect(field(root, "Name").value).toBe("blog");
});

it("tells a person who may only look what to do instead", async () => {
  const root = atrium({ person: "ana", documents: small, versions: {} }).visit("/paths/component");
  await see(root, "You can look, not change", "Ask lea, who owns shop");
  expect(() => pressable(root, "Check it")).toThrow();
  press(root, "Start a project of your own");
  await isAt("/paths/project");
  await titled(root, "Start a project");
});

it("names the file with a mistake", async () => {
  const wrong = { ...small, "projects/shop/project.yaml": { owner: "lea", runs: "nowhere" } };
  const root = atrium({ documents: wrong, versions: {} }).visit("/paths/component");
  await see(
    root,
    "A file of shop has a mistake",
    "Technical details",
    "projects/shop/project.yaml",
  );
});

it("says which previews cannot go live, and why", async () => {
  const root = atrium().visit("/paths/live");
  await see(root, "Which preview?");
  change(root, "Which preview?");
  await see(root, "dark-menu. A check failed. Correct it on its branch.");
  expect(pressable(root, "Open gift-cards").getAttribute("href")).toBe(
    "https://gift-cards.preview.example.com",
  );
});

it("lets you choose the only thing that is possible", async () => {
  const root = atrium({ documents: small, versions: {} }).visit("/paths/retire");
  await see(root, "The project shop");
  choose(root, "The project shop");
  await isAt("/paths/retire?what=project%3Ashop");
  press(root, "Check it");
  await titled(root, "Retire the project shop");
});

it("says so when no such path exists", async () => {
  await see(atrium().visit("/paths/fly"), "Nothing here", "This path does not exist");
});

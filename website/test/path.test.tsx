import { filesOf } from "@atrium/core";
import { flush } from "solid-js";
import { expect, it, vi } from "vitest";
import { go } from "../src/router.ts";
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

const small = filesOf({
  "types/components/web-app.yaml": {
    name: "Web app",
    hint: "People open it in a browser.",
    order: 1,
    answers: true,
    places: { cloud: { cost: 9 } },
  },
  "platform.yaml": {
    domains: ["example.com"],
    first: "cheapest",
    limits: { projects: 2, cost: 5 },
    retiredDays: 30,
    notRetired: [],
    places: {
      cloud: { name: "The cloud", previews: true, backups: true },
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
});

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
  choose(root, "Database");
  await see(root, "Made and connected with it.", "Which database does your code need?");
  press(root, "Check it");
  await see(root, "Choose what your code speaks.");
  choose(root, "SQLite");
  press(root, "Check it");
  await titled(root, "Add a web app called gift-cards to shop");
  await see(root, "gift-cards-db, 0.5 GB. Backed up every night");
  press(root, "Add it");
  await see(root, "gift-cards is live");
});

it("shows the price of a place together with the database", async () => {
  const root = atrium().visit(
    "/paths/component?name=gift-cards&source=code.example.com/lea/gift-cards&stores=database&speaks=PostgreSQL",
  );
  await see(root, "Atrium suggests", "shop runs there too. About €9 a month.");
  await see(root, "It talks to shop over the internet. About €12 a month");
});

it("asks for another size when the language you change to cannot hold it, and names no provider", async () => {
  const root = atrium().visit(
    "/paths/resource?project=shop&how=new&use[]=orders&speaks=PostgreSQL&size=20",
  );
  await see(root, "PostgreSQL", "20 GB");
  change(root, "Which database does your code need?");
  choose(root, "SQLite");
  await see(root, "One holds 0.5 GB at most. Choose a smaller size.");
  expect(find(root, "main").textContent).not.toMatch(/Cloudflare|Google/);
  choose(root, "0.5 GB");
  press(root, "Check it");
  await titled(root, "Add shop-db-2 to shop");
  await see(root, "shop-db-2, 0.5 GB", "SQLite");
  expect(find(root, "main").textContent).not.toMatch(/Cloudflare|Google/);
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
  change(root, "Does it need to talk to something?");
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
  await see(root, "Already chosen for you", "Namegarden");
  press(root, "Check it");
  await titled(root, "Start a project called garden");
  press(root, "Change something");
  await titled(root, "Start a project");
  await see(root, "Namegarden");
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
  await see(root, "Write shop to say that you are sure.");
  const name = field(root, "Type shop to go on");
  expect(root.textContent).not.toContain("Type the name first");
  expect(name.getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(name);
  key("Enter");
  expect(document.activeElement).toBe(pressable(root, "Retire shop"));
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
  await see(root, "Nameblog");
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
  const wrong = {
    ...small,
    ...filesOf({ "projects/shop/project.yaml": { owner: "lea", runs: "nowhere" } }),
  };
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

const answering = (
  answer: (address: string, init?: RequestInit) => Promise<unknown> | undefined,
) => {
  const before = vi.mocked(fetch).getMockImplementation();
  vi.mocked(fetch).mockImplementation(async (address, init) => {
    const own = answer(`${address}`, init);
    const found = own ? await own : await before?.(address, init);
    return found as Response;
  });
  return () => vi.mocked(fetch).mockImplementation(before ?? fetch);
};

const waiting = () => {
  let open = () => {};
  const over = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, over };
};

const busy = (root: HTMLElement) => find(root, ".path-bar [role=status]").textContent;

it("tries again when the first answer never came", async () => {
  const { visit, connection } = atrium();
  const root = visit("/projects");
  await titled(root, "Projects");
  const back = answering((address) =>
    address.endsWith("/prepare") ? Promise.resolve(new Response(null, { status: 503 })) : undefined,
  );
  press(root, "Paths");
  await vi.waitFor(() => find(root, 'main a[href="/paths/project"]'));
  find(root, 'main a[href="/paths/project"]').click();
  await see(root, "Atrium does not answer");
  back();
  expect(connection.works).toBe(true);
  press(root, "Try again");
  await titled(root, "Start a project");
  await vi.waitFor(() => expect(document.activeElement).toBe(find(root, "h1")));
});

it("opens the change that a lost press made after all", async () => {
  const { visit, api } = atrium();
  const root = visit("/paths/project?name=garden#check");
  await titled(root, "Start a project called garden");
  const back = answering((address, init) =>
    address.endsWith("/press")
      ? Promise.resolve(api.request(address, init)).then(() => Promise.reject(new Error("Lost")))
      : undefined,
  );
  press(root, "Start it");
  await see(root, "It may be saved already.");
  back();
  press(root, "Start it");
  await isAt("/changes/1");
  await see(root, "garden is ready");
});

it("does not say that nothing was saved after a lost press", async () => {
  const { visit, walk, connection } = atrium();
  const root = visit("/paths/retire?what=project:shop#check");
  await titled(root, "Retire the project shop");
  type(root, "Type shop to go on", "shop");
  connection.works = false;
  press(root, "Retire shop");
  await see(root, "It may be saved already.");
  connection.works = true;
  await walk("retire", { what: "mailer" });
  press(root, "Retire shop");
  await see(root, "Something changed since you looked.", "Your first press may have been saved.");
  expect(root.textContent).not.toContain("Nothing of yours was saved");
  expect(pressable(root, "Look in Activity").getAttribute("href")).toBe("/activity");
});

it("keeps what was read last when a press answers late", async () => {
  const { visit, walk, api } = atrium();
  const root = visit("/paths/project?name=garden#check");
  await titled(root, "Start a project called garden");
  await walk("project", { name: "garden" });
  const { open, over } = waiting();
  answering((address, init) =>
    address.endsWith("/press") ? over.then(() => api.request(address, init)) : undefined,
  );
  press(root, "Start it");
  press(root, "Change something");
  await titled(root, "Start a project");
  change(root, "Name");
  type(root, "Name", "kitchen");
  open();
  await see(root, "Something changed since you looked.");
  expect(root.textContent).not.toContain("garden exists already.");
  expect(field(root, "Name").value).toBe("kitchen");
});

it("shows the newest answer while you type, also when an older one comes later", async () => {
  const { visit, api } = atrium();
  const root = visit("/paths/project");
  await see(root, "Name");
  const { open, over } = waiting();
  answering((address, init) =>
    `${init?.body}`.includes('"shop"') ? over.then(() => api.request(address, init)) : undefined,
  );
  type(root, "Name", "shop");
  type(root, "Name", "My Photos!!");
  await see(root, "Try my-photos.");
  open();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(root.textContent).toContain("Try my-photos.");
  expect(root.textContent).not.toContain("shop exists already.");
});

it.each([
  ["lost", "It may be saved already"],
  ["refused", "Not done"],
  ["changed", "Something changed"],
])("tells somewhere else that a press was %s, with the way back", async (how, words) => {
  const { visit, walk, api } = atrium();
  const root = visit("/paths/project?name=garden#check");
  await titled(root, "Start a project called garden");
  if (how === "changed") await walk("project", { name: "garden" });
  const { open, over } = waiting();
  const obstacle = { title: "Git is busy", text: "Try again in a moment." };
  answering((address, init) => {
    if (!address.endsWith("/press")) return undefined;
    return over.then(() => {
      if (how === "lost") throw new Error("Lost");
      return how === "refused"
        ? Response.json({ outcome: "refused", obstacle })
        : api.request(address, init);
    });
  });
  press(root, "Start it");
  press(root, "Projects");
  await titled(root, "Projects");
  open();
  const message = find(root, ".result-message");
  await see(message, words, "Start a project called garden");
  press(message, "Go back to it");
  await isAt("/paths/project?name=garden");
  expect(message.textContent).toBe("");
});

it("says why an answer of a link is not needed, and leaves it out when you ask", async () => {
  const root = atrium().visit("/paths/project?name=garden&with=shop");
  await see(root, "Atrium does not need the answer “with” here");
  await isAt("/paths/project?name=garden&with=shop");
  press(root, "Leave it out");
  await isAt("/paths/project?name=garden");
  await vi.waitFor(() => press(root, "Check it"));
  await titled(root, "Start a project called garden");
});

it("does not call a missing answer a mistake when nothing answers", async () => {
  const { visit, connection } = atrium();
  const root = visit("/paths/project");
  await see(root, "Name");
  connection.works = false;
  type(root, "Name", "");
  await see(root, "Atrium does not answer. Your answers are kept.");
  press(root, "Check it");
  await vi.waitFor(() =>
    expect(document.activeElement?.textContent).toContain("Your answers are kept"),
  );
  expect(texts(root, '[aria-invalid="true"]')).toEqual([]);
});

it("says that it checks and that it saves", async () => {
  const { visit, api } = atrium();
  const root = visit("/paths/project");
  await see(root, "Name");
  const check = waiting();
  const save = waiting();
  answering((address, init) =>
    (address.endsWith("/press") ? save : check).over.then(() => api.request(address, init)),
  );
  expect(busy(root)).toBe("");
  type(root, "Name", "garden");
  press(root, "Check it");
  await vi.waitFor(() => expect(busy(root)).toBe("Checking it"));
  check.open();
  await titled(root, "Start a project called garden");
  expect(busy(root)).toBe("");
  press(root, "Start it");
  expect(busy(root)).toBe("Saving it");
  save.open();
  await isAt("/changes/1");
});

it("asks only what a link leaves open", async () => {
  const root = atrium().visit("/paths/live?what=storefront&version=c4");
  await see(root, "Already chosen for you", "storefront", "gift-cards");
  expect(texts(root, ".asked")).toEqual([]);
  change(root, "Which preview?");
  expect(texts(root, ".asked")).toHaveLength(1);
});

it("promises a way back only when the change is possible", async () => {
  const { visit } = atrium({ documents: small, versions: {} });
  const root = visit("/paths/component?name=blog&source=code.example.com/lea/blog#check");
  await see(root, "This is above your limit");
  expect(root.textContent).not.toContain("You can undo it afterwards");
});

it("waits a minute for a press, and then says that it may be saved", async () => {
  const { visit } = atrium();
  const root = visit("/paths/project?name=garden#check");
  await titled(root, "Start a project called garden");
  const limits: number[] = [];
  const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation((limit) => {
    limits.push(limit);
    return AbortSignal.abort();
  });
  answering((_, init) => (init?.signal?.aborted ? Promise.reject(init.signal.reason) : undefined));
  press(root, "Start it");
  await see(root, "It may be saved already.");
  expect(limits).toEqual([60_000]);
  timeout.mockRestore();
});

type Pretend = ReturnType<typeof atrium>;

const loseTheSave = ({ adapters }: Pretend) => {
  const save = adapters.code.save.bind(adapters.code);
  adapters.code.save = async (proposal) => {
    await save(proposal);
    adapters.code.save = save;
    throw new Error("Lost");
  };
};

const loseThePress = ({ api }: Pretend, arrives: boolean) => {
  const back = answering((address, init) => {
    if (!address.endsWith("/press")) return undefined;
    back();
    const pressed = arrives ? Promise.resolve(api.request(address, init)) : Promise.resolve();
    return pressed.then(() => Promise.reject(new Error("Lost")));
  });
};

const changesNow = async ({ api }: Pretend): Promise<{ id: string }[]> =>
  (await api.request("/api/v1/changes")).json();

it("says that it may be saved when Git saves and its answer is lost", async () => {
  const pretend = atrium();
  const root = pretend.visit("/paths/project?name=garden#check");
  await titled(root, "Start a project called garden");
  loseTheSave(pretend);
  press(root, "Start it");
  await see(root, "It may be saved already.");
  press(root, "Start it");
  await isAt("/changes/1");
  await see(root, "garden is ready");
});

it("never says somewhere else that a change is not done when Git may have saved it", async () => {
  const pretend = atrium();
  const root = pretend.visit("/paths/project?name=garden#check");
  await titled(root, "Start a project called garden");
  loseTheSave(pretend);
  press(root, "Start it");
  press(root, "Projects");
  const message = find(root, ".result-message");
  await see(message, "It may be saved already");
  expect(message.textContent).not.toContain("Not done");
});

it("does not make a change twice when its lost press was saved and still waits", async () => {
  const pretend = atrium({ checks: "wait" });
  const root = pretend.visit("/paths/project?name=garden#check");
  await titled(root, "Start a project called garden");
  loseThePress(pretend, true);
  press(root, "Start it");
  await see(root, "It may be saved already.");
  press(root, "Start it");
  await isAt("/changes/1");
  expect(await changesNow(pretend)).toHaveLength(1);
});

it("remembers a lost press when you leave the path and come back", async () => {
  const pretend = atrium({ checks: "wait" });
  const root = pretend.visit("/paths/project?name=garden#check");
  await titled(root, "Start a project called garden");
  loseThePress(pretend, true);
  press(root, "Start it");
  await see(root, "It may be saved already.");
  press(root, "Look in Activity");
  await titled(root, "Activity");
  history.back();
  await titled(root, "Start a project called garden");
  press(root, "Start it");
  await isAt("/changes/1");
  expect(await changesNow(pretend)).toHaveLength(1);
});

const retireMailer = async (root: HTMLElement) => {
  await vi.waitFor(() => type(root, "Type mailer to go on", "mailer"));
  press(root, "Retire mailer");
};

it("does not take an older change with the same title for the lost press", async () => {
  const pretend = atrium({ checks: "wait" });
  pretend.finishChecks(await pretend.walk("project", { name: "garden" }), "build");
  const root = pretend.visit("/activity");
  await vi.waitFor(() => find(root, 'main a[href="/changes/1"]'));
  go("/paths/project?name=garden#check");
  await titled(root, "Start a project called garden");
  loseThePress(pretend, false);
  press(root, "Start it");
  await see(root, "It may be saved already.");
  press(root, "Start it");
  await isAt("/changes/2");
});

it("makes a change again when its lost press was saved and undone since", async () => {
  const pretend = atrium();
  const root = pretend.visit("/activity");
  await vi.waitFor(() => find(root, ".bell"));
  go("/paths/retire?what=mailer#check");
  await vi.waitFor(() => pressable(root, "Retire mailer"));
  loseThePress(pretend, true);
  await retireMailer(root);
  await see(root, "It may be saved already.");
  await pretend.walk("bring", { what: "mailer" });
  go("/activity");
  await titled(root, "Activity");
  go("/paths/retire?what=mailer#check");
  await retireMailer(root);
  await isAt("/changes/3");
});

it("does not press again while it cannot see whether the lost press was saved", async () => {
  const pretend = atrium({ checks: "wait" });
  const root = pretend.visit("/paths/project?name=garden#check");
  await titled(root, "Start a project called garden");
  loseThePress(pretend, true);
  press(root, "Start it");
  await see(root, "It may be saved already.");
  answering((address) => (address.endsWith("/changes") ? Promise.reject(new Error()) : undefined));
  press(root, "Start it");
  await vi.waitFor(() => expect(busy(root)).toBe(""));
  await see(root, "It may be saved already.");
  expect(await changesNow(pretend)).toHaveLength(1);
});

it("keeps the questions and what was typed when Git does not answer once", async () => {
  const { visit, adapters } = atrium();
  const root = visit("/paths/project");
  await see(root, "Name");
  const read = adapters.code.read;
  adapters.code.read = () => Promise.reject(new Error("No answer"));
  type(root, "Name", "garden");
  await see(root, "pretend does not answer. Your answers are kept.");
  dispatchEvent(new Event("online"));
  await see(root, "This is how it was at");
  expect(field(root, "Name").value).toBe("garden");
  adapters.code.read = read;
  press(root, "Check it");
  await titled(root, "Start a project called garden");
});

it("never shows the check of other answers than those of the address", async () => {
  const { visit, connection } = atrium();
  const root = visit("/paths/project?name=garden#check");
  await titled(root, "Start a project called garden");
  connection.works = false;
  go("/paths/project?name=kitchen#check");
  await see(root, "Atrium does not answer. Your answers are kept.");
  expect(heading(root)).toBe("Start a project");
  connection.works = true;
  press(root, "Check it");
  await titled(root, "Start a project called kitchen");
});

it("puts the focus on what is chosen when you change it", async () => {
  const root = atrium().visit("/paths/component?name=gift-cards&stores=database");
  await see(root, "What does it store?");
  change(root, "What does it store?");
  expect(document.activeElement).toBe(find(root, 'input[value="Database"]'));
});

const arriveFromElsewhere = (href: string) => {
  history.pushState(null, "", href);
  dispatchEvent(new PopStateEvent("popstate"));
  flush();
};

it("starts at the questions when somebody else made the address", async () => {
  const root = atrium().visit("/");
  await see(root, "Good");
  arriveFromElsewhere("/paths/project?name=garden#check");
  await titled(root, "Start a project");
  await see(root, "Already chosen for you", "garden");
  arriveFromElsewhere("/paths/project?name=kitchen#check");
  await see(root, "kitchen");
  expect(heading(root)).toBe("Start a project");
  press(root, "Check it");
  await titled(root, "Start a project called kitchen");
});

it("goes back to the questions when the browser brings the page back as it was", async () => {
  const root = atrium().visit("/paths/project?name=garden#check");
  await titled(root, "Start a project called garden");
  dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  flush();
  await titled(root, "Start a project");
});

import { expect, it } from "vitest";
import { readDocuments as read, repositoryAt } from "./description.ts";
import { documents, shop } from "./example.test-support.ts";
import { specIn } from "./files.ts";

it("reads the projects, what they hold and the people from the documents of Git", () => {
  const { projects, components, resources, endpoints, people, platform } = read(documents());
  expect(projects.get("shop")).toMatchObject({ owner: "lea", privacy: "public", runs: "cloud" });
  expect(projects.get("shop")?.members.get("sam")).toBe("change");
  expect(components.get("orders")).toMatchObject({
    project: "shop",
    type: "service",
    source: { repository: "code.example.com/lea/orders" },
    uses: ["shop-db"],
  });
  expect(resources.get("shop-db")).toMatchObject({ project: "shop", type: "database" });
  expect(endpoints.get("shop.example.com")).toMatchObject({ to: "storefront", openTo: "internet" });
  expect(people.get("lea")).toMatchObject({
    runsPlatform: false,
    limits: { projects: 5, cost: 25 },
  });
  expect(platform?.places.get("home")).toMatchObject({ name: "At home", home: true });
});

it("gives the limits of the platform to a person without their own, and none to who runs it", () => {
  const { people } = read(
    documents({ "people/kim.yaml": {}, "people/sam.yaml": { runsPlatform: true } }),
  );
  expect(people.get("kim")?.limits).toEqual({ projects: 5, cost: 25 });
  expect(people.get("sam")?.limits).toBeUndefined();
});

it("says which file cannot be read and why, and still reads the other projects", () => {
  const { projects, faults } = read(
    documents({ [`${shop}/components/orders.yaml`]: { type: "robot", runs: "cloud" } }),
  );
  expect(faults).toEqual([
    {
      path: `${shop}/components/orders.yaml`,
      project: "shop",
      text: "spec.type must be one of web-app, service, background-job, scheduled-task",
    },
  ]);
  expect(projects.has("blog")).toBe(true);
});

it.each([
  ["project.yaml", { members: {}, privacy: "public", runs: "cloud" }, "spec.owner is missing"],
  [
    "project.yaml",
    { owner: "lea", privacy: "public", runs: "moon" },
    "spec.runs is “moon”, and the platform does not have it",
  ],
  [
    "project.yaml",
    { owner: "lea", privacy: "public", runs: "cloud", members: { kim: "all" } },
    "spec.members.kim must be one of look, change",
  ],
  ["project.yaml", "a text", "it does not hold fields"],
  [
    "components/orders.yaml",
    { type: "service", runs: "cloud" },
    "spec.repository or spec.image is missing",
  ],
  [
    "resources/shop-db.yaml",
    { type: "database", runs: "cloud", retired: { since: "soon", until: "2026-12-31", by: "lea" } },
    "spec.retired.since must be a day, such as 2026-12-29",
  ],
  [
    "endpoints/shop.example.com.yaml",
    { to: "atrium", openTo: "internet" },
    "spec.to is “atrium”, and shop has no such component",
  ],
  ["components/orders.yaml", null, "it does not hold fields"],
  ["resources/shop-db.yaml", {}, "spec.type is missing"],
  [
    "components/shop-db.yaml",
    { type: "service", runs: "cloud", image: "x.example/y:1" },
    "the name shop-db is used twice",
  ],
])("finds the fault in %s", (file, document, text) => {
  expect(
    read(documents({ [`${shop}/${file}`]: document })).faults.map((fault) => fault.text),
  ).toContain(text);
});

it("says that a project without its own file cannot be read", () => {
  const { faults } = read(
    documents({
      "projects/lost/components/thing.yaml": {
        type: "service",
        runs: "cloud",
        repository: "a.example/b/c",
      },
    }),
  );
  expect(faults).toContainEqual({
    path: "projects/lost/project.yaml",
    project: "lost",
    text: "it is missing",
  });
});

it("reads no platform when its file is missing", () => {
  const { platform, faults } = read(new Map());
  expect(platform).toBeUndefined();
  expect(faults).toContainEqual({ path: "platform.yaml", text: "it is missing" });
});

it("leaves the files of other tools alone", () => {
  const { faults } = read(
    documents({ "clusters/kind-loc-01/example/demo/configmap-test.yaml": { kind: "ConfigMap" } }),
  );
  expect(faults).toEqual([]);
});

it.each([
  [{ retiredDays: 0 }, "spec.retiredDays must be a whole number from 1 to 3650"],
  [{ retiredDays: 3651 }, "spec.retiredDays must be a whole number from 1 to 3650"],
  [
    { limits: { projects: 1, cost: Number.NaN } },
    "spec.limits.cost must be a number, zero or more",
  ],
  [{ first: 3 }, "spec.first must be a text"],
  [{ first: "" }, "spec.first must be a text"],
  [{ retiredDays: 1.5 }, "spec.retiredDays must be a whole number from 1 to 3650"],
  [{ limits: { projects: -1, cost: 25 } }, "spec.limits.projects must be a number, zero or more"],
  [{ domains: "example.com" }, "spec.domains must be a list of texts"],
  [{ reserved: ["*.example.com"] }, "spec.reserved holds “*.example.com”, which is not an address"],
  [
    { places: { home: { name: "At home", home: "yes" } } },
    "spec.places.home.home must be true or false",
  ],
  [
    { resources: { database: "moon" } },
    "spec.resources.database is “moon”, and the platform does not have it",
  ],
  [
    {
      places: { home: { name: "At home", offers: { queue: 0 } } },
      resources: { database: "home" },
    },
    "spec.resources.database is “home”, and that place offers no database",
  ],
  [
    { resources: { database_: "home" } },
    "spec.resources.database_ is not a field here, it must be database",
  ],
  [
    { places: { home: { name: "At home", offers: { database: { largest: 1 } } } } },
    "spec.places.home.offers.database.cost is missing",
  ],
  [
    { places: { home: { name: "At home", offers: { database: { cost: 0, largest: 0 } } } } },
    "spec.places.home.offers.database.largest must be more than zero",
  ],
  [
    {
      places: {
        one: { name: "One", offers: { database: { cost: 0, speaks: "SQLite" } } },
        two: { name: "Two", offers: { database: 0 } },
      },
    },
    "spec.places.two.offers.database.speaks is missing, and the offer of one has it",
  ],
  [
    {
      places: {
        one: { name: "One", offers: { database: { cost: 0, speaks: "PostgreSQL" } } },
        two: { name: "Two", offers: { database: { cost: 0, speaks: "postgresql" } } },
      },
    },
    "spec.places.two.offers.database.speaks is “postgresql”, and one writes it “PostgreSQL”",
  ],
])("finds the fault %j in the file of the platform", (wrong, text) => {
  const platform = { ...specIn(documents().get("platform.yaml")), ...wrong };
  const { faults } = read(documents({ "platform.yaml": platform }));
  expect(faults).toContainEqual({ path: "platform.yaml", text });
});

it("knows whose project it is, even when the rest of its file has a mistake", () => {
  const { faults } = read(documents({ [`${shop}/project.yaml`]: { owner: "lea", runs: "moon" } }));
  expect(faults).toContainEqual(expect.objectContaining({ project: "shop", owner: "lea" }));
});

it.each([1, 3650])("keeps what is retired for %i days when the platform says so", (days) => {
  const platform = { ...specIn(documents().get("platform.yaml")), retiredDays: days };
  expect(read(documents({ "platform.yaml": platform })).platform?.retiredDays).toBe(days);
});

it.each([
  "code.example.com/lea/storefront",
  "https://code.example.com/lea/storefront.git",
  "HTTP://Code.example.com:443/lea/storefront/",
  "code.example.com./lea/storefront.git.git",
])("reads one repository under each spelling: %s", (address) => {
  expect(repositoryAt(address)).toBe("code.example.com/lea/storefront");
  const file = `${shop}/components/storefront.yaml`;
  const document = { type: "web-app", repository: address, runs: "cloud" };
  expect(read(documents({ [file]: document })).components.get("storefront")?.source).toEqual({
    repository: "code.example.com/lea/storefront",
  });
});

it("believes only the file of a project about its owner", () => {
  const { faults } = read(documents({ "projects/blog/components/x.yaml": { owner: "lea" } }));
  expect(faults[0]).not.toHaveProperty("owner");
});

it("reads a domain in small letters", () => {
  const platform = { ...specIn(documents().get("platform.yaml")), domains: ["Example.com"] };
  expect(read(documents({ "platform.yaml": platform })).platform?.domains).toEqual(["example.com"]);
});

it("lets the project that comes first keep a name, whatever its case", () => {
  const queue = { type: "queue", runs: "cloud" };
  const { faults } = read(
    documents({
      "projects/garden/resources/seeds.yaml": queue,
      "projects/garden-two/resources/Seeds.yaml": queue,
    }),
  );
  expect(faults.map(({ path }) => path)).toContain("projects/garden-two/resources/Seeds.yaml");
  expect(faults.map(({ path }) => path)).not.toContain("projects/garden/resources/seeds.yaml");
});

it.each([
  [
    "people/kim.yaml",
    { limit: { projects: 1, cost: 5 } },
    "spec.limit is not a field here, it must be limits",
  ],
  [
    `${shop}/components/orders.yaml`,
    { type: "service", image: "a.example/b:1", runs: "cloud", use: [] },
    "spec.use is not a field here, it must be uses",
  ],
  [
    `${shop}/project.yaml`,
    { owner: "lea", Members: {}, privacy: "public", runs: "cloud" },
    "spec.Members is not a field here, it must be members",
  ],
  [
    `${shop}/project.yaml`,
    { owner: "lea", privacy: "public", runs: "cloud", retierd: {} },
    "spec.retierd is not a field here, it must be retired",
  ],
])("does not pass over a field with a typo in %s: %j", (path, document, text) => {
  expect(read(documents({ [path]: document })).faults).toContainEqual(
    expect.objectContaining({ path, text }),
  );
});

it("knows a repository by the address for SSH too, and that an empty mark retires nothing", () => {
  expect(
    ["git@code.example.com:lea/shop.git", "ssh://git@code.example.com/lea/shop"].map(repositoryAt),
  ).toEqual(["code.example.com/lea/shop", "code.example.com/lea/shop"]);
  const document = { type: "web-app", repository: "a.example/b/c", runs: "cloud", retired: null };
  const { claims } = read(documents({ [`${shop}/components/orders.yaml`]: document }));
  expect(claims).toContainEqual({
    project: "shop",
    component: "orders",
    repository: "a.example/b/c",
    runs: true,
  });
});

it.each([
  "projects/shop/components/big.yml",
  "projects/shop/component/big.yaml",
  "projects/shop/projects.yaml",
])("does not pass over a file in the wrong place: %s", (path) => {
  const { faults } = read(documents({ [path]: { type: "service" } }));
  expect(faults).toEqual([
    { path, project: "shop", text: "Atrium does not know this kind of file here" },
  ]);
});

it.each([
  "code.example.com:0443/lea/storefront",
  "code.example.com:00022/lea/storefront",
  "https://code.example.com../lea/storefront",
  "code.example.com.:443/lea/storefront",
  "code.example.com:443./lea/storefront",
  "code.example.com/lea/storefront.git/",
  "code.example.com/lea/storefront//",
  "https://lea@code.example.com/lea/storefront",
  "git://code.example.com/lea/storefront",
  "lea@code.example.com:lea/storefront",
  "lea@code.example.com:443/lea/storefront",
  "git@code.example.com:/lea/storefront",
  "https://code.example.com//lea/storefront",
])("knows a repository by one address, also when it is written as %s", (address) => {
  expect(repositoryAt(address)).toBe("code.example.com/lea/storefront");
});

it("reads a very long address as fast as a short one", () => {
  const start = performance.now();
  for (const part of [".git", ".", ":0", "/", ":443"]) {
    repositoryAt(`a.example/${part.repeat(100_000)}x`);
    repositoryAt(`${part.repeat(100_000)}x/a/b`);
    repositoryAt(`a.example/x${part.repeat(100_000)}`);
    repositoryAt(`${part.repeat(100_000)}`);
  }
  expect(performance.now() - start).toBeLessThan(1000);
});

it("reads the addresses that the platform keeps for itself in small letters", () => {
  const platform = { ...specIn(documents().get("platform.yaml")), reserved: ["Login.example.com"] };
  expect(read(documents({ "platform.yaml": platform })).platform?.reserved).toEqual([
    "login.example.com",
  ]);
});

it("does not let a component use what is not in its own project", () => {
  const path = "projects/blog/components/site.yaml";
  const site = { type: "service", image: "a.example/b:1", runs: "cloud" };
  const faults = (uses: string[]) =>
    read(documents({ [path]: { ...site, uses } })).faults.filter((fault) => fault.path === path);
  expect(faults([])).toEqual([]);
  for (const name of ["shop-db", "nothing-db"]) {
    expect(faults([name])).toEqual([
      {
        path,
        project: "blog",
        text: `spec.uses names “${name}”, and blog has no such resource`,
      },
    ]);
  }
});

it.each(["shop-db", "storefront"])(
  "does not take a resource called %s for what has that name in another project",
  (name) => {
    const using = { type: "service", image: "a.example/b:1", runs: "cloud", uses: [name] };
    const { faults } = read(
      documents({
        "projects/zeta/project.yaml": {
          owner: "sam",
          members: {},
          privacy: "private",
          runs: "cloud",
        },
        [`projects/zeta/resources/${name}.yaml`]: { type: "database", runs: "cloud" },
        "projects/zeta/components/secret.yaml": using,
      }),
    );
    expect(faults.map(({ path }) => path).sort()).toEqual([
      "projects/zeta/components/secret.yaml",
      `projects/zeta/resources/${name}.yaml`,
    ]);
  },
);

it.each(["storefront", "shop-db"])(
  "does not lead an endpoint to what is called %s in another project",
  (name) => {
    const { endpoints, faults } = read(
      documents({
        "projects/zeta/project.yaml": {
          owner: "sam",
          members: {},
          privacy: "public",
          runs: "cloud",
        },
        [`projects/zeta/components/${name}.yaml`]: {
          type: "service",
          image: "a.example/b:1",
          runs: "cloud",
        },
        "projects/zeta/endpoints/secret.example.com.yaml": { to: name, openTo: "internet" },
      }),
    );
    expect(endpoints.has("secret.example.com")).toBe(false);
    expect(faults).toContainEqual({
      path: "projects/zeta/endpoints/secret.example.com.yaml",
      project: "zeta",
      text: `spec.to is “${name}”, and zeta has no such component`,
    });
  },
);

it("reads the moment a project started to the millisecond", () => {
  const path = `${shop}/project.yaml`;
  const started = (written: string) =>
    read(
      documents({ [path]: { ...specIn(documents().get(path)), started: written } }),
    ).projects.get("shop")?.started;
  expect(started("2026-12-04T10:00:00Z")).toBe("2026-12-04T10:00:00.000Z");
  expect(started("2026-12-04T10:00:00.120Z")).toBe("2026-12-04T10:00:00.120Z");
});

it.each(["yesterday", "2026-12-29T25:00:00Z", "2026-12-29 10:00"])(
  "does not take %s for the moment a project started",
  (started) => {
    const path = `${shop}/project.yaml`;
    const file = { ...specIn(documents().get(path)), started };
    expect(read(documents({ [path]: file })).faults).toContainEqual(
      expect.objectContaining({
        path,
        text: "spec.started must be a moment, such as 2026-12-29T10:00:00Z",
      }),
    );
  },
);

it("reads an offer as its price, or with what else there is to know about it", () => {
  const cloud = {
    name: "Cloudflare",
    backups: true,
    offers: { queue: 2, database: { cost: 0, largest: 0.5, speaks: "SQLite", backups: false } },
  };
  const platform = {
    ...specIn(documents().get("platform.yaml")),
    places: { cloud },
    resources: { database: "cloud" },
  };
  const found = read(documents({ "platform.yaml": platform })).platform;
  expect(found?.places.get("cloud")?.offers).toEqual(
    new Map([
      ["database", { cost: 0, largest: 0.5, speaks: "SQLite", backups: false }],
      ["queue", { cost: 2, backups: true }],
    ]),
  );
  expect(found?.resources).toEqual(new Map([["database", "cloud"]]));
});

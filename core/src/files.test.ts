import { expect, it } from "vitest";
import { readDocuments as read, repositoriesIn } from "./description.ts";
import type { Json } from "./documents.ts";
import { documents, shop } from "./example.test-support.ts";
import { prepareAs } from "./example-paths.test-support.ts";
import { filesOf } from "./files.ts";

const apiVersion = "platform.gsuquet.com/v1alpha1";
const path = `${shop}/components/orders.yaml`;
const spec = { type: "service", repository: "a.example/lea/orders", runs: "cloud" };
const orders = { apiVersion, kind: "Component", metadata: { name: "orders" }, spec };
const withFile = (file: Json, at = path) => new Map([...documents(), [at, file]]);

it("reads a file in the shape of a Kubernetes resource", () => {
  const { components, faults } = read(withFile(orders));
  expect(faults).toEqual([]);
  expect(components.get("orders")).toMatchObject({ project: "shop", type: { id: "service" } });
});

it.each([
  ["platform.yaml", "Platform", "platform"],
  ["people/lea.yaml", "Person", "lea"],
  ["groups/makers.yaml", "Group", "makers"],
  ["projects/garden/project.yaml", "Project", "garden"],
  ["projects/garden/components/plants.yaml", "Component", "plants"],
  ["projects/garden/resources/plants-db.yaml", "Resource", "plants-db"],
  ["projects/garden/endpoints/garden.example.com.yaml", "Endpoint", "garden.example.com"],
  ["projects/garden/releases/plants.yaml", "Release", "plants"],
  ["types/components/service.yaml", "ComponentType", "service"],
  ["types/resources/queue.yaml", "ResourceType", "queue"],
])("writes %s as a %s called %s", (file, kind, name) => {
  const made = { apiVersion, kind, metadata: { name }, spec: { note: "by hand" } };
  expect(filesOf({ [file]: { note: "by hand" } })).toEqual({ [file]: made });
});

it.each([
  [spec, "apiVersion is missing"],
  [{ ...orders, apiVersion: "v1" }, `apiVersion must be ${apiVersion}`],
  [{ ...orders, kind: "Resource" }, "kind must be Component"],
  [{ ...orders, kind: undefined as never }, "kind must be a text"],
  [{ ...orders, metadata: {} }, "metadata.name is missing"],
  [{ ...orders, metadata: { name: "order" } }, "metadata.name must be orders, as in its path"],
  [{ apiVersion, kind: "Component", metadata: { name: "orders" } }, "spec is missing"],
  [{ ...orders, spec: "none" }, "spec does not hold fields"],
  [
    { apiVersion, kind: "Component", metadata: { name: "orders" }, Spec: spec },
    "Spec is not a field here, it must be spec",
  ],
])("says what is wrong around the fields: %j", (file, text) => {
  expect(read(withFile(file)).faults).toEqual([{ path, project: "shop", text }]);
});

it("reads a person without a field of their own", () => {
  const lea = { apiVersion, kind: "Person", metadata: { name: "lea" }, spec: {} };
  expect(read(withFile(lea, "people/lea.yaml")).people.get("lea")?.runsPlatform).toBe(false);
});

it("asks for the name of a field as Kubernetes writes it", () => {
  const file = `${shop}/endpoints/shop.example.com.yaml`;
  const { faults } = read(documents({ [file]: { to: "storefront", "open-to": "internet" } }));
  expect(faults.map(({ text }) => text)).toEqual([
    "spec.open-to is not a field here, it must be openTo",
  ]);
});

const around = { apiVersion, kind: "Component", metadata: { name: "orders" } };
const { repository, ...rest } = spec;

it.each<[string, Json]>([
  ["written without its shape", spec],
  ["with a typo in spec", { ...around, spc: spec }],
  ["with another word for spec", { ...around, specification: spec }],
  ["with one line outside spec", { ...around, spec: rest, repository }],
  ["with an empty spec beside another", { ...around, spec: {}, specs: { repository } }],
  ["with a list in spec", { ...around, spec: [{ repository }] }],
  ["with a list of repositories", { ...around, spec: { ...rest, repository: [repository] } }],
  [
    "with a map for the repository",
    { ...around, spec: { ...rest, repository: { at: repository } } },
  ],
  [
    "with an image and a line outside spec",
    { ...around, spec: { ...rest, image: "x:1" }, repository },
  ],
])("still knows which repository a file claims when it is %s", (_, file) => {
  const { claims, components } = read(withFile(file));
  expect(components.has("orders")).toBe(false);
  expect(claims).toContainEqual({ project: "shop", component: "orders", repository, runs: true });
});

it("takes the claims of a name that is used twice from its own file", () => {
  const mine = { type: "service", repository: "a.example/sam/orders", runs: "cloud" };
  const { claims } = read(documents({ "projects/zoo/components/orders.yaml": mine }));
  const of = (project: string) =>
    claims
      .filter((claim) => claim.project === project && claim.component === "orders")
      .map((claim) => claim.repository);
  expect(of("zoo")).toEqual(["a.example/sam/orders"]);
  expect(of("shop")).toEqual(["code.example.com/lea/orders"]);
});

it("takes no claim from a note around the fields of a file that is right", () => {
  const { claims, faults } = read(withFile({ ...orders, links: { repository: "a.example/x/y" } }));
  expect(faults).toEqual([]);
  expect(claims.filter(({ component }) => component === "orders")).toEqual([
    { project: "shop", component: "orders", repository, runs: true },
  ]);
});

it.each([
  ["limits", "limits"],
  ["limit", "limits"],
])("does not pass over %s when it is written outside spec", (written, field) => {
  const kim = { apiVersion, kind: "Person", metadata: { name: "kim" }, spec: {} };
  const file = { ...kim, [written]: { projects: 1, cost: 0 } };
  expect(read(withFile(file, "people/kim.yaml")).faults).toEqual([
    {
      path: "people/kim.yaml",
      text: `${written} is not a field here, it must be spec.${field}`,
    },
  ]);
});

it.each<Json[]>([
  [{ owner: "lea" }],
  [
    {
      apiVersion,
      kind: "Project",
      metadata: { name: "shop" },
      spec: { runs: "cloud" },
      owner: "lea",
    },
  ],
  [{ apiVersion, kind: "Project", metadata: { name: "shop" }, spc: { owner: "lea" } }],
  [{ apiVersion, kind: "Project", metadata: { name: "shop" }, spec: [{ owner: "lea" }] }],
])("still knows whose project it is when owner is not under spec: %j", (held) => {
  const file = `${shop}/project.yaml`;
  expect(read(withFile(held, file)).faults).toContainEqual(
    expect.objectContaining({ path: file, owner: "lea" }),
  );
});

it.each<[string, Json]>([
  ["two are named", { spc: { owner: "lea" }, owner: "sam" }],
  ["it is a label", { metadata: { labels: { owner: "team" } }, spec: { runs: "cloud" } }],
  ["it is a member", { spec: { members: { owner: "look" } } }],
  ["it is empty", { spec: { owner: "" } }],
])("does not guess the owner of a project when %s", (_, held) => {
  const file = `${shop}/project.yaml`;
  const fault = read(withFile(held, file)).faults.find((one) => one.path === file);
  expect(fault).not.toHaveProperty("owner");
});

it.each<[string, Json]>([
  ["in spec", { spec: { members: { sam: "change", kim: "look" } } }],
  ["outside spec", { members: { sam: "change", kim: "look" } }],
])("still knows who may change a project when its file names them %s", (_, held) => {
  const file = `${shop}/project.yaml`;
  expect(read(withFile(held, file)).faults).toContainEqual(
    expect.objectContaining({ path: file, changers: ["sam"] }),
  );
});

it("does not choose between a field in spec and the same one beside it", () => {
  const limits = { projects: 1, cost: 0 };
  const lea = { apiVersion, kind: "Person", metadata: { name: "lea" }, limits };
  const file = { ...lea, spec: { limits: { projects: 9, cost: 900 } } };
  expect(read(withFile(file, "people/lea.yaml")).faults.map(({ text }) => text)).toEqual([
    "limits is not a field here, it must be spec.limits",
  ]);
});

it("claims a repository once, however often a file with a mistake names it", () => {
  const { claims } = read(withFile({ ...orders, kind: "Service", repository }));
  expect(claims.filter(({ component }) => component === "orders")).toHaveLength(1);
});

it("does not take a component for retired when its mark holds nothing", () => {
  const { claims } = read(withFile({ ...orders, spec: { ...spec, retired: false } }));
  expect(claims.find(({ component }) => component === "orders")?.runs).toBe(true);
});

it.each(["Shop.example.com", "shop", "shop.example.com@a.example"])(
  "does not take %s for the address of an endpoint",
  (name) => {
    const file = `${shop}/endpoints/${name}.yaml`;
    const { faults } = read(documents({ [file]: { to: "storefront", openTo: "internet" } }));
    expect(faults).toContainEqual({
      path: file,
      project: "shop",
      text: `${name} is not an address`,
    });
  },
);

it("keeps what it does not know, around the fields too", () => {
  const file = `${shop}/endpoints/shop.example.com.yaml`;
  const metadata = { name: "shop.example.com", labels: { season: "winter" } };
  const held = {
    apiVersion,
    kind: "Endpoint",
    metadata,
    spec: { to: "storefront", openTo: "internet", note: "by hand" },
    more: true,
  };
  const { press } = prepareAs("lea", "reach", { who: "nobody" }, { [file]: held });
  expect(press?.edit).toEqual({
    kind: "write",
    documents: { [file]: { ...held, spec: { ...held.spec, openTo: "nobody" } } },
  });
});

it("names each repository that a component comes from once", () => {
  const again = { ...orders, metadata: { name: "again" } };
  const files = new Map([...withFile(orders), ...withFile(again, `${shop}/components/again.yaml`)]);
  expect(repositoriesIn(files).filter((one) => one === spec.repository)).toEqual([spec.repository]);
});

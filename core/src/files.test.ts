import { expect, it } from "vitest";
import { readDocuments as read } from "./description.ts";
import type { Json } from "./documents.ts";
import { documents, shop } from "./example.test-support.ts";
import { prepareAs } from "./example-paths.test-support.ts";
import { filesOf } from "./files.ts";

const apiVersion = "atrium.gsuquet.com/v1alpha1";
const path = `${shop}/components/orders.yaml`;
const spec = { type: "service", repository: "a.example/lea/orders", runs: "cloud" };
const orders = { apiVersion, kind: "Component", metadata: { name: "orders" }, spec };
const withFile = (file: Json, at = path) => new Map([...documents(), [at, file]]);

it("reads a file in the shape of a Kubernetes resource", () => {
  const { components, faults } = read(withFile(orders));
  expect(faults).toEqual([]);
  expect(components.get("orders")).toMatchObject({ project: "shop", type: "service" });
});

it.each([
  ["platform.yaml", "Platform", "platform"],
  ["people/lea.yaml", "Person", "lea"],
  ["projects/garden/project.yaml", "Project", "garden"],
  ["projects/garden/components/plants.yaml", "Component", "plants"],
  ["projects/garden/resources/plants-db.yaml", "Resource", "plants-db"],
  ["projects/garden/endpoints/garden.example.com.yaml", "Endpoint", "garden.example.com"],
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
  [{ apiVersion, kind: "Component", metadata: { name: "orders" } }, "spec.type is missing"],
  [{ ...orders, spec: "none" }, "spec does not hold fields"],
  [
    { apiVersion, kind: "Component", metadata: { name: "orders" }, Spec: spec },
    "Spec is not a field here, it must be spec",
  ],
])("says what is wrong around the fields: %j", (file, text) => {
  expect(read(withFile(file)).faults).toEqual([{ path, project: "shop", text }]);
});

it("reads a person without a field of their own", () => {
  const lea = { apiVersion, kind: "Person", metadata: { name: "lea" } };
  expect(read(withFile(lea, "people/lea.yaml")).people.get("lea")?.runsPlatform).toBe(false);
});

it("asks for the name of a field as Kubernetes writes it", () => {
  const file = `${shop}/endpoints/shop.example.com.yaml`;
  const { faults } = read(documents({ [file]: { to: "storefront", "open-to": "internet" } }));
  expect(faults.map(({ text }) => text)).toEqual([
    "spec.open-to is not a field here, it must be openTo",
  ]);
});

it.each([
  ["written without its shape", spec],
  ["with a typo in spec", { ...orders, spec: null, spc: spec }],
])("still knows which repository a file claims when it is %s", (_, file) => {
  expect(read(withFile(file)).claims).toContainEqual({
    project: "shop",
    component: "orders",
    repository: "a.example/lea/orders",
    runs: true,
  });
});

it("does not take a mark outside spec for a retired component", () => {
  const { claims, components } = read(withFile({ ...orders, retired: { by: "lea" } }));
  expect(components.get("orders")?.retired).toBeUndefined();
  expect(claims.find(({ component }) => component === "orders")?.runs).toBe(true);
});

it("still knows whose project it is when its file is written without its shape", () => {
  const file = `${shop}/project.yaml`;
  expect(read(withFile({ owner: "lea" }, file)).faults).toContainEqual(
    expect.objectContaining({ path: file, owner: "lea" }),
  );
});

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

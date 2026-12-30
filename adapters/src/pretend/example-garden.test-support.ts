import { versions } from "./example.ts";

export const storefrontOfGarden = "code.example.com/lea/storefront";

const { [storefrontOfGarden]: storefront, ...others } = versions;
if (!storefront) throw new Error("The example has no storefront");

export const versionsOfGarden = {
  ...others,
  [storefrontOfGarden]: {
    ...storefront,
    belongsTo: { ...storefront.belongsTo, projects: ["garden"] },
  },
};

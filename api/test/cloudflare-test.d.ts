declare module "cloudflare:test" {
  type Database = import("@atrium/adapters/passkeys").Database;
  export const env: { PASSKEYS: Database; INDEX: Database };
}

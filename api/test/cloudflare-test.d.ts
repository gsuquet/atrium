declare module "cloudflare:test" {
  export const env: { PASSKEYS: import("@atrium/adapters/passkeys").Database };
}

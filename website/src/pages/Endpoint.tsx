import type { PageProps } from "../routes.ts";
import { Page } from "../shell/Page.tsx";

export function Endpoint(_props: PageProps) {
  return <Page title="Endpoint" />;
}

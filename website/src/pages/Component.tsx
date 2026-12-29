import type { PageProps } from "../routes.ts";
import { Page } from "../shell/Page.tsx";

export function ComponentPage(_props: PageProps) {
  return <Page title="Component" />;
}

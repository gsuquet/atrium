export function linkTo(address: string): string | undefined {
  const href = `https://${address}`;
  return URL.canParse(href) && new URL(href).host === address ? href : undefined;
}

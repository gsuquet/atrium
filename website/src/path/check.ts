import type { Way } from "@atrium/core";
import { hrefs } from "../router.ts";

export const checkMark = "#check";

export const checkHref = (way: Pick<Way, "path" | "answers">) => `${hrefs.path(way)}${checkMark}`;

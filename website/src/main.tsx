import { render } from "@solidjs/web";
import { App } from "./App.tsx";
import { routeFor } from "./routes.ts";
import { loadNewRelease } from "./shell/newRelease.ts";
import "./main.css";

loadNewRelease();
routeFor(location.pathname)?.page.preload?.();
render(() => <App />, document.body);

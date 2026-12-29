import { render } from "@solidjs/web";
import { App } from "./App.tsx";
import { routeFor } from "./routes.ts";
import "./main.css";

routeFor(location.pathname)?.page.preload?.();
render(() => <App />, document.body);

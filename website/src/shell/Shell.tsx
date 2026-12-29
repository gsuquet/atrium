import { createSignal, type Element, Errored, Loading, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Bell } from "../components/Bell.tsx";
import { Offline } from "../components/Message.tsx";
import { Navigation, type Section } from "../components/Navigation.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { hour } from "../words.ts";
import { idOf, Notifications } from "./Notifications.tsx";
import { Results } from "./Results.tsx";
import "./Shell.css";

function Quietly(props: { fallback?: Element; children: Element }) {
  return (
    <Errored fallback={() => props.fallback}>
      <Loading fallback={props.fallback}>{props.children}</Loading>
    </Errored>
  );
}

function Account() {
  const { me, notices, kept } = useAtrium();
  const [open, setOpen] = createSignal(false);
  const close = () => {
    setOpen(false);
    kept.setSeen(notices().lines.map(idOf));
  };
  return (
    <>
      <Bell
        needYou={notices().count}
        somethingNew={notices().lines.some((line) => !kept.seen().includes(idOf(line)))}
        onPress={() => setOpen(true)}
      />
      <a class="you" href="/you" aria-label={`You, ${me().name}`}>
        <span>{me().name.slice(0, 1).toUpperCase()}</span>
      </a>
      <Sheet title="Notifications" panel open={open()} onClose={close}>
        <Notifications onClose={close} />
      </Sheet>
    </>
  );
}

export function Shell(props: { section?: Section; onAPath?: boolean; children: Element }) {
  const { me, lostAt } = useAtrium();
  return (
    <>
      <a class="skip" href="#content">
        Go to the content
      </a>
      <header class="shell">
        <a class="brand" href="/">
          <picture>
            <source srcset="/logo/atrium-24-dark.svg" media="(prefers-color-scheme: dark)" />
            <img src="/logo/atrium-24.svg" alt="" width="32" height="32" />
          </picture>
          Atrium
        </a>
        <Quietly fallback={<Navigation current={props.section} onAPath={props.onAPath} />}>
          <Navigation
            current={props.section}
            onAPath={props.onAPath}
            runsThePlatform={me().runsPlatform}
          />
        </Quietly>
        <div class="account">
          <Quietly>
            <Account />
          </Quietly>
        </div>
      </header>
      <Show when={lostAt()}>{(at) => <Offline since={hour(at())} />}</Show>
      <main id="content" tabindex="-1">
        {props.children}
      </main>
      <Quietly>
        <Results />
      </Quietly>
    </>
  );
}

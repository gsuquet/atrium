import { createSignal, type Element, Errored, Loading, onSettled, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Bell } from "../components/Bell.tsx";
import { Offline } from "../components/Message.tsx";
import { Navigation, type Section } from "../components/Navigation.tsx";
import { Sheet } from "../components/Sheet.tsx";
import type { Look } from "../kept.ts";
import { hour } from "../words.ts";
import { keepFocus } from "./keepFocus.ts";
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

function Notices() {
  const { notices, kept } = useAtrium();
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
      <Sheet title="Notifications" panel open={open()} onClose={close}>
        <Errored fallback={() => <p>Not everything could be read. Try again in a moment.</p>}>
          <Notifications onClose={close} />
        </Errored>
      </Sheet>
    </>
  );
}

function You() {
  const { me } = useAtrium();
  return (
    <a class="you" href="/you" aria-label={`You, ${me().name}`}>
      <span>{me().name.slice(0, 1).toUpperCase()}</span>
    </a>
  );
}

const darkWhen: Record<Look, string> = {
  "As the device": "(prefers-color-scheme: dark)",
  Light: "not all",
  Dark: "all",
};

function Logo() {
  const { kept } = useAtrium();
  return (
    <picture>
      <source srcset="/logo/atrium-24-dark.svg" media={darkWhen[kept.look()]} />
      <img src="/logo/atrium-24.svg" alt="" width="32" height="32" />
    </picture>
  );
}

export function Shell(props: { section?: Section; onAPath?: boolean; children: Element }) {
  const { me, lostAt } = useAtrium();
  let content!: HTMLElement;
  onSettled(() => keepFocus(content));
  return (
    <>
      <button
        type="button"
        class="skip"
        onClick={() => {
          content.focus();
          content.scrollIntoView?.();
        }}
      >
        Go to the content
      </button>
      <header class="shell">
        <a class="brand" href="/">
          <Logo />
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
            <Notices />
          </Quietly>
          <Quietly>
            <You />
          </Quietly>
        </div>
      </header>
      <Show when={lostAt()}>{(at) => <Offline since={hour(at())} />}</Show>
      <main id="content" tabindex="-1" ref={content}>
        {props.children}
      </main>
      <Quietly>
        <Results />
      </Quietly>
    </>
  );
}

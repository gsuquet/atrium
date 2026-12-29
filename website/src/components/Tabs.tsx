import { createEffect, createUniqueId, type Element, For, Show } from "solid-js";
import "./Tabs.css";

export function Tabs<Name extends string>(props: {
  label: string;
  tabs: readonly { name: Name; needsALook?: boolean }[];
  chosen: NoInfer<Name>;
  onChoose: (name: Name) => void;
  children: Element;
}) {
  const id = createUniqueId();
  const buttons = new Map<Name, HTMLButtonElement>();
  let strip!: HTMLDivElement;

  createEffect(
    () => props.chosen,
    (chosen) => {
      const button = buttons.get(chosen);
      if (button) {
        strip.scrollLeft = button.offsetLeft - (strip.clientWidth - button.offsetWidth) / 2;
      }
    },
  );

  const idOf = (name: Name) => `${id}-${props.tabs.findIndex((tab) => tab.name === name)}`;

  const move = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    const names = props.tabs.map(({ name }) => name);
    const at = names.indexOf(props.chosen);
    const to = {
      ArrowLeft: at - 1,
      ArrowRight: at + 1,
      Home: 0,
      End: names.length - 1,
    }[event.key];
    const name = to === undefined ? undefined : names.at(to % names.length);
    if (name !== undefined) {
      event.preventDefault();
      buttons.get(name)?.focus();
      props.onChoose(name);
    }
  };

  return (
    <>
      <div class="tabs" role="tablist" aria-label={props.label} ref={strip} onKeyDown={move}>
        <For each={props.tabs} keyed={(tab) => tab.name}>
          {(tab) => (
            <button
              type="button"
              role="tab"
              id={idOf(tab().name)}
              aria-controls={`${id}-panel`}
              aria-selected={tab().name === props.chosen ? "true" : "false"}
              tabindex={tab().name === props.chosen ? 0 : -1}
              ref={(button) => buttons.set(tab().name, button)}
              onClick={() => props.onChoose(tab().name)}
            >
              {tab().name}
              <Show when={tab().needsALook}>
                <span class="unseen">, needs a look</span>
                <span class="dot" />
              </Show>
            </button>
          )}
        </For>
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={idOf(props.chosen)}>
        {props.children}
      </div>
    </>
  );
}

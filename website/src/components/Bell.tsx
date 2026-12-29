import { Show } from "solid-js";
import { Icon } from "./Icon.tsx";
import "./Bell.css";

export function Bell(props: { needYou: number; somethingNew: boolean; onPress: () => void }) {
  const news = () => {
    if (props.needYou > 0) {
      return props.needYou === 1 ? "1 needs you" : `${props.needYou} need you`;
    }
    return props.somethingNew ? "something new" : "nothing new";
  };
  return (
    <button
      type="button"
      class="bell"
      aria-label={`Notifications, ${news()}`}
      onClick={() => props.onPress()}
    >
      <Icon name="bell" size={22} />
      <Show
        when={props.needYou > 0}
        fallback={
          <Show when={props.somethingNew}>
            <span class="dot" />
          </Show>
        }
      >
        <span class="count">{props.needYou}</span>
      </Show>
    </button>
  );
}

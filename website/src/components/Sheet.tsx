import { createEffect, createUniqueId, type Element, Show } from "solid-js";
import { TextButton } from "./Button.tsx";
import "./Sheet.css";

export function Sheet(props: {
  title: string;
  open: boolean;
  onClose: () => void;
  panel?: boolean;
  children: Element;
}) {
  const id = createUniqueId();
  let dialog!: HTMLDialogElement;

  createEffect(
    () => props.open,
    (open) => {
      if (open && !dialog.open) {
        dialog.showModal();
      }
      if (!open && dialog.open) {
        dialog.close();
      }
    },
  );

  return (
    <dialog
      class={["sheet", { panel: props.panel }]}
      ref={dialog}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        props.onClose();
      }}
      onClose={() => {
        if (props.open && !dialog.open) {
          props.onClose();
        }
      }}
    >
      <Show when={props.open}>
        <div class="sheet-top">
          <h2 id={id}>{props.title}</h2>
          <TextButton onPress={props.onClose}>Close</TextButton>
        </div>
        {props.children}
      </Show>
    </dialog>
  );
}

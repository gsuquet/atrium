import { createSignal } from "solid-js";
import { address } from "../router.ts";

export interface Message {
  text: string;
  label: string;
  href: string;
  stays?: true;
}

const isOpen = ({ href }: Message) => {
  const { path, search } = address();
  return href === path || href === `${path}${search}`;
};

export function createMessages() {
  const [messages, setMessages] = createSignal<readonly Message[]>([]);
  return {
    message: () => messages()[0],
    tell: (...told: Message[]) => void setMessages((before) => [...before, ...told]),
    closeMessage: () => void setMessages(([, ...others]) => others),
    closeOpened: () => void setMessages((before) => before.filter((one) => !isOpen(one))),
  };
}

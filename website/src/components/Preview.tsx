import { Button, TextButton } from "./Button.tsx";
import type { Action } from "./Press.tsx";
import { type Status, StatusMark } from "./StatusMark.tsx";
import "./notice.css";

export function Preview(props: {
  branch: string;
  detail: string;
  address: string;
  status: Status;
  action: Action;
  change: { number: number; href: string };
}) {
  return (
    <article class="notice">
      <header>
        <StatusMark {...props.status} />
      </header>
      <h3>{props.branch}</h3>
      <p>{props.detail}</p>
      <p>{props.address}</p>
      <div class="notice-actions">
        <Button {...props.action} kind="quiet" small>
          {props.action.label}
        </Button>
        <TextButton href={`https://${props.address}`}>Open it</TextButton>
        <TextButton href={props.change.href}>Change {props.change.number}</TextButton>
      </div>
    </article>
  );
}

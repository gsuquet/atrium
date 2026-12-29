import "./StatusMark.css";

export type State = "works" | "slow" | "failed" | "ready" | "running" | "not-yet";

export interface Status {
  state: State;
  word: string;
}

const circle = "M8 1.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13Z";

const drawings: Record<State, { shape: string; sign: string }> = {
  works: { shape: circle, sign: "M5 8.3l2.1 2.1L11 6" },
  slow: { shape: "M8 1.8L14.8 14H1.2Z", sign: "M8 6.2v3.4M8 11.8v.1" },
  failed: {
    shape: "M5.2 1.2h5.6l4 4v5.6l-4 4H5.2l-4-4V5.2Z",
    sign: "M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8",
  },
  ready: { shape: circle, sign: "M8 11V5.2M5.5 7.6L8 5.1l2.5 2.5" },
  running: { shape: circle, sign: "M8 4.6V8l2.3 1.6" },
  "not-yet": { shape: circle, sign: "" },
};

export const needsALook = (status?: Status) =>
  status?.state === "slow" || status?.state === "failed";

export function StatusShape(props: { state: State }) {
  return (
    <svg
      class={["status-shape", props.state]}
      width="16"
      height="16"
      viewBox="0 0 16 16"
      aria-hidden="true"
    >
      <path class="shape" d={drawings[props.state].shape} />
      <path class="sign" d={drawings[props.state].sign} />
    </svg>
  );
}

export function StatusMark(props: Status) {
  return (
    <span class={["status-mark", props.state]}>
      <StatusShape state={props.state} />
      {props.word}
    </span>
  );
}

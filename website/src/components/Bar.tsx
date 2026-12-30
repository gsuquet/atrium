import "./Bar.css";

export function Bar(props: { percent: number }) {
  return (
    <div class="bar" aria-hidden="true">
      <span style={{ width: `${Math.min(props.percent, 100)}%` }} />
    </div>
  );
}

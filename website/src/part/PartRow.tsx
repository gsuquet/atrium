import { Row } from "../components/Row.tsx";
import { iconOfType, retired } from "../states.ts";
import { isGone, type Part } from "../things.ts";
import { hrefOfPart, type Placed } from "./things.ts";

export function PartRow(props: { placed: Placed<Part> }) {
  const thing = () => props.placed.thing;
  return (
    <Row
      icon={iconOfType(thing().type)}
      title={thing().name}
      detail={thing().typeName}
      status={isGone(thing()) ? retired : undefined}
      href={hrefOfPart(props.placed)}
    />
  );
}

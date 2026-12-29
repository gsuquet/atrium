import { Row } from "../components/Row.tsx";
import { iconOfType, retired } from "../states.ts";
import { isGone, type Part } from "../things.ts";
import { hrefOfPart, type Placed } from "./things.ts";

export function PartRow(props: { placed: Placed<Part>; from: string }) {
  const thing = () => props.placed.thing;
  const elsewhere = () =>
    props.placed.project.name === props.from ? "" : ` in ${props.placed.project.name}`;
  return (
    <Row
      icon={iconOfType(thing().type)}
      title={thing().name}
      detail={`${thing().typeName}${elsewhere()}`}
      status={isGone(thing()) ? retired : undefined}
      href={hrefOfPart(props.placed)}
    />
  );
}

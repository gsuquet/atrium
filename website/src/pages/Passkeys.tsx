import type { AddAnswer, Obstacle as Found } from "@atrium/core";
import { createMemo, createSignal, Errored, Loading, Show } from "solid-js";
import { api, isStopped } from "../api.ts";
import { Button } from "../components/Button.tsx";
import { Facts } from "../components/Facts.tsx";
import { Fold } from "../components/Fold.tsx";
import { confirmWith, makePasskey } from "../passkey.ts";
import { Obstacle } from "../path/Obstacle.tsx";
import { count, day } from "../words.ts";

const notAdded: Found = {
  title: "The passkey was not added",
  text: "Your browser gave none, or Atrium did not answer. Try again.",
};

async function addOne(): Promise<AddAnswer> {
  const made = await makePasskey(await api.askForPasskey());
  const answer = await api.addPasskey({ made });
  if (answer.outcome !== "confirm") return answer;
  return api.addPasskey({ made, proof: await confirmWith(answer.ask) });
}

function Mine() {
  const [turn, setTurn] = createSignal(0);
  const [obstacle, setObstacle] = createSignal<Found>();
  const [adding, setAdding] = createSignal(false);
  const seen = createMemo(() => {
    turn();
    return api.passkeys();
  });
  const all = () => seen().passkeys;
  const add = async () => {
    setAdding(true);
    setObstacle(undefined);
    try {
      const answer = await addOne();
      if (answer.outcome === "added") setTurn(turn() + 1);
      else setObstacle(answer.outcome === "refused" ? answer.obstacle : notAdded);
    } catch (error) {
      setObstacle(isStopped(error) ? error.obstacle : notAdded);
    }
    setAdding(false);
  };

  return (
    <Show when={seen().possible}>
      <Fold
        title="Passkeys"
        detail={all().length > 0 ? count(all().length, "passkey") : "You have none yet"}
      >
        <p>
          You confirm a risky change with a passkey: to retire something, or to open it to the
          internet. Keep two, on two devices, in case you lose one.
        </p>
        <Facts
          facts={all().map(({ addedAt }, index) => ({
            name: `Passkey ${index + 1}`,
            value: `Added on ${day(addedAt)}`,
          }))}
        />
        <Show when={obstacle()}>{(found) => <Obstacle obstacle={found()} />}</Show>
        <div>
          <Button off={adding()} onPress={add}>
            {all().length > 0 ? "Add another passkey" : "Add a passkey"}
          </Button>
        </div>
      </Fold>
    </Show>
  );
}

export function Passkeys() {
  return (
    <Errored
      fallback={<p>Atrium could not read your passkeys. Open this page again in a moment.</p>}
    >
      <Loading>
        <Mine />
      </Loading>
    </Errored>
  );
}

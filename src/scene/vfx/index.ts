import type { GameEvent } from "../../sim/types";
import type { Part, PartContext } from "../contract";
import { createCelebration } from "./celebration";
import { createDisasters } from "./disasters";
import { createDriving } from "./driving";
import { createImpacts } from "./impacts";
import { createKit } from "./kit";
import { createPlaces } from "./places";
import { createPowers } from "./powers";

/**
 * Everything that happens for a moment: contacts, powers, wrecks, falls, turbo, charge, victory.
 *
 * kit.ts holds the drawing tools, one draw call each. The files named after moments tell the
 * stories with them. Effects are written once at birth and animated by the graphics chip.
 */
export function createVfxPart({ shared, renderer }: PartContext): Part {
  const kit = createKit(shared);
  const impacts = createImpacts(kit);
  const powers = createPowers(kit);
  const disasters = createDisasters(kit);
  const driving = createDriving(kit);
  const celebration = createCelebration(kit);
  const places = createPlaces(kit);
  let warmFrames = 0;

  function react(e: GameEvent) {
    kit.fromCar(e.id);
    switch (e.kind) {
      case "land": return places.land(e);
      case "thud": return places.thud(e);
      case "bounce": return places.bounce(e);
      case "pad": return places.pad(e);
      case "hit": return impacts.hit(e);
      case "bump": return impacts.bump(e);
      case "block": return impacts.block(e);
      case "wreck": return disasters.wreck(e);
      case "fall": return disasters.fall(e);
      case "power": return powers.activate(e);
      case "charge": return driving.charge(e.id);
    }
  }

  return {
    root: kit.root,
    sync(_game, view) {
      kit.clear();
      powers.clear();
      disasters.clear();
      driving.clear();
      if (view === "menu") return;
      renderer.initTexture(kit.atlas);
      kit.warm();
      warmFrames = 2;
    },
    update(frame) {
      kit.begin(frame);
      for (const e of frame.events) react(e);
      driving.update();
      powers.update();
      disasters.update();
      celebration.update();
      kit.end();
      if (warmFrames > 0) {
        warmFrames--;
        kit.warm();
      }
    },
    dispose() {
      kit.dispose();
    },
  };
}

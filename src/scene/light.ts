import * as T from "three";
import type { PartFrame, SharedUniforms } from "./contract";
import { toDirection } from "./sky";
import type { SkyLook } from "./skies";

const WHITE = new T.Color(1, 1, 1);

/** Direction and radiance of the sun in a round. The low tier paints its floor with it ahead of time. */
export const battleSun = (look: SkyLook) => ({
  direction: toDirection(look.sun.azimuth, 42).normalize(),
  color: new T.Color(look.sun.color).multiplyScalar(look.sun.intensity),
});

/**
 * The only lights in the game: a sun, and a counter light from the opposite side.
 * The painted sky gives all ambient light and reflections. Both lights stay in the scene in every
 * view, because adding, removing or hiding one makes three.js recompile all lit materials.
 */
export function createLight(shared: SharedUniforms) {
  const root = new T.Group();
  root.name = "light";
  const key = new T.DirectionalLight();
  const rim = new T.DirectionalLight();
  root.add(key, key.target, rim);
  // Only the garage casts real shadows. In battle the floor shader draws them for almost nothing.
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, {
    left: -5,
    right: 5,
    top: 5,
    bottom: -5,
    near: 1,
    far: 30,
  });
  key.shadow.normalBias = 0.03;
  key.shadow.bias = -0.0004;

  return {
    root,
    update({ view, camera, quality }: PartFrame, look: SkyLook) {
      const menu = view === "menu";
      key.color.setHex(look.sun.color);
      key.intensity = look.sun.intensity;
      rim.color.setHex(look.rim.color);
      rim.intensity = look.rim.intensity;
      key.castShadow = quality.shadows;
      if (menu) {
        // Show the paint: studio light with a hint of the arena, equally strong in every arena.
        key.color.lerp(WHITE, 0.55);
        key.intensity = 3.9 / look.grade.exposure;
        rim.intensity = 3.4 / look.grade.exposure;
        // Garage: key from the upper left of the frame, counter light from behind right.
        key.position.set(-0.55, 0.7, 0.45).applyQuaternion(camera.quaternion);
        key.position.multiplyScalar(14);
        rim.position.set(0.75, 0.25, -0.6).applyQuaternion(camera.quaternion);
      } else {
        toDirection(look.sun.azimuth, 42, key.position);
        toDirection(look.sun.azimuth + 180, 22, rim.position);
      }
      shared.uSun.value.copy(key.position).normalize();
      // Radiance, as three.js uses it: diffuse light = albedo * uSunColor * dot(n, uSun) / PI.
      shared.uSunColor.value.copy(key.color).multiplyScalar(key.intensity);
    },
    dispose() {
      key.dispose();
    },
  };
}

export type Turn = 0 | 90 | -90;

type Point = { x: number; y: number };
type Box = { left: number; top: number; right: number; bottom: number };
type Edges<T> = { top: T; right: T; bottom: T; left: T };

const normalize = (angle: number) => ((angle % 360) + 360) % 360;

export function turnFor(
  width: number,
  height: number,
  angle?: number,
  lastLandscape?: number,
): Turn {
  if (height <= width) return 0;
  if (angle === undefined) return 90;
  // Keep the picture facing the last landscape heading when the device tips.
  const delta = normalize((lastLandscape ?? 0) - angle);
  if (delta === 270) return -90;
  if (delta === 90) return 90;
  return normalize(angle) === 180 ? -90 : 90;
}

/** Maps a point on the glass into the unturned axes of the given box. */
export function pointOnSurface(point: Point, box: Box, turn: Turn): Point {
  if (turn === 90) return { x: point.y - box.top, y: box.right - point.x };
  if (turn === -90) return { x: box.bottom - point.y, y: point.x - box.left };
  return { x: point.x - box.left, y: point.y - box.top };
}

export function surfaceInsets<T>(edges: Edges<T>, turn: Turn): Edges<T> {
  const { top, right, bottom, left } = edges;
  if (turn === 90)
    return { top: right, right: bottom, bottom: left, left: top };
  if (turn === -90)
    return { top: left, right: top, bottom: right, left: bottom };
  return edges;
}

const sides = { top: "top", right: "right", bottom: "bottom", left: "left" };
const widthLimits = [640, 700, 760, 800, 900, 1100];
const heightLimits = [430, 650, 720];

export function watchPlaySurface(surface: HTMLElement) {
  const viewport = surface.parentElement!;
  const orientation = window.screen.orientation;
  let turn: Turn | undefined;
  let lastLandscape: number | undefined;
  let previousAngle = orientation?.angle;
  let width = 0;
  let height = 0;
  const held = new Map<number, Element>();
  const remember = (event: PointerEvent) => {
    if (!(event.target instanceof Element)) return;
    if (event.type === "pointerdown" || held.has(event.pointerId))
      held.set(event.pointerId, event.target);
  };
  const forget = (event: PointerEvent) => held.delete(event.pointerId);

  const update = () => {
    const box = viewport.getBoundingClientRect();
    const angle = orientation?.angle;
    if (box.width > box.height && !orientation?.type?.startsWith("portrait"))
      lastLandscape = angle;
    const next = turnFor(box.width, box.height, angle, lastLandscape);
    if (turn !== next || angle !== previousAngle) {
      const pointers = [...held];
      held.clear();
      for (const [pointerId, target] of pointers) {
        target.dispatchEvent(
          new PointerEvent("pointercancel", { bubbles: true, pointerId }),
        );
        // A button may request capture before gotpointercapture reaches us.
        let capture: Element | null = target;
        while (capture && !capture.hasPointerCapture(pointerId))
          capture = capture.parentElement;
        capture?.releasePointerCapture(pointerId);
      }
    }
    previousAngle = angle;
    if (turn !== next) {
      turn = next;
      surface.dataset.playTurn = String(turn);
      for (const [edge, physical] of Object.entries(surfaceInsets(sides, turn)))
        surface.style.setProperty(
          `--inset-${edge}`,
          `env(safe-area-inset-${physical}, 0px)`,
        );
    }
    const w = next ? box.height : box.width;
    const h = next ? box.width : box.height;
    if (w === width && h === height) return;
    width = w;
    height = h;
    surface.style.setProperty("--play-width", `${w}px`);
    surface.style.setProperty("--play-height", `${h}px`);
    surface.dataset.playSize = [
      ...widthLimits.filter((limit) => w <= limit).map((limit) => `w${limit}`),
      ...heightLimits.filter((limit) => h <= limit).map((limit) => `h${limit}`),
    ].join(" ");
  };

  update();
  const resize =
    typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
  resize?.observe(viewport);
  window.addEventListener("resize", update);
  window.addEventListener("orientationchange", update);
  orientation?.addEventListener?.("change", update);
  surface.addEventListener("pointerdown", remember, true);
  surface.addEventListener("gotpointercapture", remember, true);
  window.addEventListener("pointerup", forget, true);
  window.addEventListener("pointercancel", forget, true);
  return () => {
    resize?.disconnect();
    window.removeEventListener("resize", update);
    window.removeEventListener("orientationchange", update);
    orientation?.removeEventListener?.("change", update);
    surface.removeEventListener("pointerdown", remember, true);
    surface.removeEventListener("gotpointercapture", remember, true);
    window.removeEventListener("pointerup", forget, true);
    window.removeEventListener("pointercancel", forget, true);
  };
}

import { useEffect, useRef } from "react";
import { arenaInfo, floorState, getStage, outlinesAfter } from "../game.ts";
import { USE_STAGES } from "../scene/contract.ts";
import type { Game } from "../sim/types.ts";
import { paintRadar, type RadarMap } from "./stagePaint.ts";
import type { Match } from "../match/match.ts";
import { radarPosition, radarVisible } from "../radar.ts";
import { useFrame, useServices, useSignal } from "./context.ts";
import { counted } from "./probe.ts";

const CYAN = "#46faff",
  CORAL = "#ff466e",
  YELLOW = "#ffda37",
  INK = "#070921",
  WHITE = "#f6f8ff";

/** Metres from the middle to the rim. Stages are far longer, so distant rivals wait on the rim. */
const REACH = USE_STAGES ? 42 : 34,
  ZOOM = 72 / REACH;

/** The painted maps of the arena in play, one per number of collapses. */
let mapsArena = "",
  mapsWalls = false,
  maps: (RadarMap | undefined)[] = [];
/** Called every frame, so nothing is allocated once the map is painted. */
export function radarMap(game: Game, fallen: number): RadarMap {
  const { arena, walls } = game.config;
  if (arena !== mapsArena || walls !== mapsWalls) {
    mapsArena = arena;
    mapsWalls = walls;
    maps = [];
  }
  const ready = maps[fallen];
  if (ready) return ready;
  const stage = getStage(arena);
  return (maps[fallen] = paintRadar(
    stage,
    fallen,
    outlinesAfter(stage, fallen),
    walls,
  ));
}
/** Paints what the round will need while the child still waits for GO. */
export function useRadarMaps() {
  const { match } = useServices();
  useEffect(() => {
    if (!USE_STAGES) return;
    const game = match.round.current,
      { collapse } = getStage(game.config.arena),
      last = collapse && !game.config.walls ? collapse.count : 0;
    let next = 0;
    const timer = setInterval(() => {
      if (match.round.current !== game || next > last)
        return clearInterval(timer);
      radarMap(game, next++);
    }, 120);
    return () => clearInterval(timer);
  }, [match]);
}

/** Heading-up radar on a small canvas, redrawn at display rate without React. */
export function Radar() {
  counted("Radar");
  const canvas = useRef<HTMLCanvasElement>(null),
    paint = useRef<CanvasRenderingContext2D | null>(null),
    scale = useRef(1);
  useEffect(() => {
    const el = canvas.current!;
    const fit = () => {
      const px = Math.round(
        el.clientWidth * Math.min(devicePixelRatio || 1, 2),
      );
      if (!px) return;
      el.width = el.height = px;
      scale.current = px / 160;
      paint.current = el.getContext("2d");
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useRadarMaps();
  // The rival the child just hit gets a short ring.
  const hit = useRef({ id: -1, left: 0 });
  useSignal((s) => {
    if (s.kind === "struckRival") hit.current = { id: s.id, left: 60 };
  });
  useFrame((match) => {
    if (paint.current) draw(paint.current, scale.current, match, hit.current);
  });
  return (
    <canvas
      ref={canvas}
      className="radar"
      role="img"
      aria-label="Radar. Your white arrow points up. Friends are cyan circles, rivals are pink triangles."
    />
  );
}
function ring(
  c: CanvasRenderingContext2D,
  r: number,
  color: string,
  width: number,
) {
  c.beginPath();
  c.arc(80, 80, r, 0, Math.PI * 2);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}
const spot = { x: 0, y: 0 };
const blink = matchMedia("(prefers-reduced-motion: reduce)");
function drawStage(
  c: CanvasRenderingContext2D,
  k: number,
  game: Game,
  ox: number,
  oz: number,
  heading: number,
) {
  const floor = floorState(game),
    warning = floor.warning,
    m = radarMap(game, floor.fallen);
  c.translate(80, 80);
  c.rotate(-heading);
  c.scale(ZOOM / m.scale, ZOOM / m.scale);
  const x = (m.x0 - ox) * m.scale,
    y = (m.z0 - oz) * m.scale;
  c.drawImage(m.map, x, y);
  if (warning && m.shaking) {
    // 1.25 slow waves a second, in step with the warning beeps.
    c.globalAlpha = blink.matches
      ? 0.75
      : 0.5 + 0.4 * Math.sin(game.time * 1.25 * Math.PI * 2);
    c.drawImage(m.shaking, x, y);
    c.globalAlpha = 1;
  }
  c.setTransform(k, 0, 0, k, 0, 0);
}
/** The old round floor. Goes away with USE_STAGES. */
function drawRing(
  c: CanvasRenderingContext2D,
  game: Game,
  ox: number,
  oz: number,
  heading: number,
) {
  const info = arenaInfo(game),
    zoom = ZOOM;
  const mid = radarPosition(-ox, -oz, heading, zoom);
  c.beginPath();
  c.arc(mid.x, mid.y, info.outer * zoom, 0, Math.PI * 2);
  c.fillStyle = "rgba(84,104,170,.5)";
  c.fill();
  c.lineWidth = 5;
  c.strokeStyle = game.config.walls ? CYAN : YELLOW;
  c.stroke();
  if (info.warning > 0) {
    c.beginPath();
    c.arc(
      mid.x,
      mid.y,
      ((info.outer + info.warning) / 2) * zoom,
      0,
      Math.PI * 2,
    );
    c.lineWidth = (info.outer - info.warning) * zoom;
    c.strokeStyle = "rgba(255,138,40,.75)";
    c.stroke();
  }
  if (info.inner > 0) {
    c.beginPath();
    c.arc(mid.x, mid.y, info.inner * zoom, 0, Math.PI * 2);
    c.fillStyle = INK;
    c.fill();
    c.lineWidth = 4;
    c.strokeStyle = "#ff8a28";
    c.stroke();
  }
}
function draw(
  c: CanvasRenderingContext2D,
  k: number,
  match: Match,
  hit: { id: number; left: number },
) {
  const game = match.round.current,
    poses = match.poses,
    id = match.focus,
    focus = game.cars[id],
    ox = poses[id * 3],
    oz = poses[id * 3 + 1],
    heading = poses[id * 3 + 2],
    zoom = ZOOM;
  c.setTransform(k, 0, 0, k, 0, 0);
  c.clearRect(0, 0, 160, 160);
  c.save();
  c.beginPath();
  c.arc(80, 80, 76, 0, Math.PI * 2);
  c.fillStyle = "rgba(7,9,33,.82)";
  c.fill();
  c.clip();
  if (USE_STAGES) drawStage(c, k, game, ox, oz, heading);
  else drawRing(c, game, ox, oz, heading);
  for (const car of game.cars) {
    if (car.id === id || !radarVisible(car, focus)) continue;
    const p = radarPosition(
      poses[car.id * 3] - ox,
      poses[car.id * 3 + 1] - oz,
      heading,
      zoom,
      spot,
    );
    // Keep far cars on the rim, so the child always knows where to turn.
    const dx = p.x - 80,
      dy = p.y - 80,
      d = Math.hypot(dx, dy),
      pull = d > 66 ? 66 / d : 1,
      friend = car.team === focus.team;
    c.save();
    c.translate(80 + dx * pull, 80 + dy * pull);
    c.globalAlpha = car.hp > 0 ? (pull < 1 ? 0.75 : 1) : 0.4;
    c.fillStyle = friend ? CYAN : CORAL;
    c.strokeStyle = INK;
    c.lineWidth = 2;
    c.beginPath();
    if (friend) c.arc(0, 0, 6, 0, Math.PI * 2);
    else {
      // On the rim it is a signpost that points the way. Closer, it shows how the rival drives.
      c.rotate(
        pull < 1 ? Math.atan2(dx, -dy) : poses[car.id * 3 + 2] - heading,
      );
      c.moveTo(0, -9);
      c.lineTo(7, 7);
      c.lineTo(-7, 7);
      c.closePath();
    }
    c.fill();
    c.stroke();
    c.restore();
    if (hit.left > 0 && hit.id === car.id) {
      c.beginPath();
      c.arc(80 + dx * pull, 80 + dy * pull, 11, 0, Math.PI * 2);
      c.strokeStyle = YELLOW;
      c.lineWidth = 3;
      c.stroke();
    }
  }
  if (hit.left > 0) hit.left--;
  c.beginPath();
  c.moveTo(80, 67);
  c.lineTo(90, 91);
  c.lineTo(80, 86);
  c.lineTo(70, 91);
  c.closePath();
  c.fillStyle = WHITE;
  c.strokeStyle = INK;
  c.lineWidth = 2.5;
  c.fill();
  c.stroke();
  c.restore();
  ring(c, 76, "#444d70", 3);
}

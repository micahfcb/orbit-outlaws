import type { Game } from "./game.ts";
import { arenaInfo } from "./game.ts";
import { radarPosition, radarVisible, watchedCar } from "./radar.ts";

export function Radar({
  game,
  hitTarget,
}: {
  game: Game;
  hitTarget: number | null;
}) {
  const focus = watchedCar(game),
    arena = arenaInfo(game);
  const scale = 65 / Math.max(38, arena.outer);
  const center = { x: 80, y: 80 };
  const markers = game.cars.filter((car) => radarVisible(car, focus));
  return (
    <aside
      className="radar"
      aria-label={`Heading-relative radar. ${game.cars[0].fallen ? "Following spectator camera." : "Your white triangle points up."} Cyan allies, pink rivals. Nose ticks show heading.`}
    >
      <svg
        viewBox="0 0 160 160"
        role="img"
        aria-label="Arena and driver positions"
      >
        <circle className="radar-back" cx={center.x} cy={center.y} r="76" />
        <path className="radar-grid" d="M80 8v144M8 80h144" />
        <circle
          className={`radar-boundary ${game.config.walls ? "guarded" : ""}`}
          cx="80"
          cy="80"
          r={arena.outer * scale}
        />
        {arena.inner > 0 && (
          <circle
            className="radar-lava"
            cx="80"
            cy="80"
            r={arena.inner * scale}
          />
        )}
        {arena.warning > 0 && (
          <circle
            className="radar-warning"
            cx="80"
            cy="80"
            r={arena.warning * scale}
          />
        )}
        {markers.map((car) => {
          const position = radarPosition(car.x, car.z, focus.a, scale);
          const own = car.id === focus.id;
          return (
            <g
              key={car.id}
              transform={`translate(${position.x} ${position.y}) rotate(${((car.a - focus.a) * 180) / Math.PI})`}
              className={`radar-car ${own ? "radar-own" : car.team === focus.team ? "radar-ally" : "radar-rival"} ${car.hp <= 0 ? "radar-wreck" : ""}`}
            >
              {car.id === hitTarget && <circle className="radar-hit" r="7" />}
              <path className="radar-nose" d={own ? "M0-6v-5" : "M0-3v-6"} />
              {own ? <path d="M0-6 5 5 0 2-5 5z" /> : <circle r="3.4" />}
              {car.hp <= 0 && (
                <path className="radar-wreck-cross" d="m-3-3 6 6m0-6-6 6" />
              )}
            </g>
          );
        })}
        <path className="radar-forward" d="m76 8 4-5 4 5" />
      </svg>
      <span>
        RADAR <b>{game.cars[0].fallen ? "WATCHING" : "YOU ▲"}</b>
      </span>
    </aside>
  );
}

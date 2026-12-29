import { STARS } from "./progress.ts";

export function nextGoal(earned: number, saved: number) {
  const all = earned | saved;
  return (["rear", "trick", "rolling", "win"] as const).find(
    (goal) => !(all & STARS[goal]),
  );
}

export function goalResult(
  goal: keyof typeof STARS,
  earned: number,
  saved: number,
) {
  if (earned & STARS[goal]) return "earned";
  return saved & STARS[goal] ? "saved" : "open";
}

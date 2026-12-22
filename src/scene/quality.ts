import type { Quality, Tier } from "./contract";

const ORDER: Tier[] = ["low", "mid", "high"];
const RATIO: Record<Tier, number> = { low: 1, mid: 1.15, high: 1.5 };
/** Most pixels one frame may fill, so a very large screen does not cost more than a tablet. */
const PIXELS: Record<Tier, number> = { low: 1.2e6, mid: 1.9e6, high: 2.8e6 };

const STORE = "orbit-outlaws:tier";
const MEMORY_DAYS = 7;
/** A frame later than this missed the 60 Hz beat. */
const LATE = 1 / 48;
/** Late frames needed out of one window before the picture gets simpler. */
const WINDOW = 45;
const TOO_LATE = 18;
/** On the lowest tier, the picture gets softer before the game gets slower. */
const SHARPNESS = [1, 0.8, 0.65];
/** How much more one frame costs on the next richer tier. Measured on the graphics chip. */
const NEXT_COST: Record<Tier, number> = { low: 2.9, mid: 1.8, high: 1 };
/** GPU time one frame may take, so that 60 Hz also holds with the page, sound and heat. */
const ROOMY = 8,
  TIGHT = 14;
const PROOF_TRIES = 3;

type Memory = { tier: Tier; failed: Tier | null; cut: number; day: number };
const today = () => Math.floor(Date.now() / 864e5);

function recall(): Memory | null {
  try {
    const m = JSON.parse(localStorage.getItem(STORE) ?? "null") as Memory;
    return m &&
      ORDER.includes(m.tier) &&
      [0, 1, 2].includes(m.cut) &&
      today() - m.day < MEMORY_DAYS
      ? m
      : null;
  } catch {
    return null;
  }
}

/**
 * A first guess from the graphics chip. A touch device never starts above `mid`, because its browser
 * hides the exact chip or its age. It earns `high` with a measured frame, see prove().
 */
export function guessTier(gpu: string, touch: boolean): Tier {
  const tier = guessFromName(gpu);
  return touch && tier === "high" ? "mid" : tier;
}
function guessFromName(gpu: string): Tier {
  const g = gpu.toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render/.test(g)) return "low";
  const adreno = /adreno[^0-9]*(\d)(\d\d)/.exec(g);
  if (adreno)
    return Number(adreno[1]) >= 7 || (adreno[1] === "6" && +adreno[2] >= 40)
      ? "high"
      : Number(adreno[1]) >= 6
        ? "mid"
        : "low";
  const mali = /mali-([a-z])(\d+)/.exec(g);
  if (mali) return mali[1] === "g" && Number(mali[2]) >= 57 ? "mid" : "low";
  if (/powervr|videocore|tegra|intel.*hd graphics/.test(g)) return "low";
  if (/apple|nvidia|radeon|geforce|iris|arc/.test(g)) return "high";
  return "high";
}

/**
 * Chooses how rich the picture is.
 * - Down: quickly, when 18 of 45 frames are late. Below `low`, the picture gets softer in two steps.
 * - Up: only in the garage, only one time per visit, and only after a test frame proved spare time.
 * - A tier that failed is not tried again on this device for a week, so the choice cannot flip-flop.
 */
export function createQuality(options: {
  canPost: boolean;
  gpu: string;
  touch: boolean;
}) {
  const wanted = new URLSearchParams(location.search).get("tier") as Tier;
  const pinned = ORDER.includes(wanted) ? wanted : null;
  const memory = pinned ? null : recall();
  let failed: Tier | null = memory?.failed ?? null;
  let locked = !!pinned,
    cut = memory?.cut ?? 0,
    tries = 0;

  const current: Quality = { tier: "low", dpr: 1, shadows: false, post: false };
  const canPost = (tier: Tier) => options.canPost && tier !== "low";
  function apply(tier: Tier) {
    current.tier = tier;
    current.post = canPost(tier);
  }
  // Without a high-range target the rich tiers lose their point, so stay on the direct path.
  const first = options.canPost ? guessTier(options.gpu, options.touch) : "low";
  apply(pinned ?? memory?.tier ?? first);

  let frames = 0,
    late = 0,
    sum = 0,
    rest = 0.8;
  /** Average frame time at the tier we first left, to spot a screen that is capped at 30 Hz. */
  let trouble: { tier: Tier; average: number } | null = null;

  function settle(seconds = 0.6) {
    rest = seconds;
    frames = late = sum = 0;
  }
  function change(tier: Tier) {
    apply(tier);
    settle(1);
    remember();
  }
  function remember() {
    if (pinned) return;
    try {
      const { tier } = current;
      const m: Memory = { tier, failed, cut, day: today() };
      localStorage.setItem(STORE, JSON.stringify(m));
    } catch {
      // Private mode: the guess simply runs again next time.
    }
  }

  return {
    current,
    canPost,
    /** Ignore the next moments: a load, a new view or a new size. */
    settle,
    /** Pixel ratio for a canvas of this CSS size. */
    ratio(width: number, height: number) {
      const cap = Math.sqrt(PIXELS[current.tier] / (width * height));
      current.dpr = Math.min(
        window.devicePixelRatio || 1,
        RATIO[current.tier] * (current.tier === "low" ? SHARPNESS[cut] : 1),
        Math.max(0.65, cap),
      );
      return current.dpr;
    },
    /** Every tier this visit can still reach during a round, richest first. */
    reachable(): Tier[] {
      if (locked) return [current.tier];
      return ORDER.slice(0, ORDER.indexOf(current.tier) + 1).reverse();
    },
    /** Shows another tier to the parts for a moment. Call the result to go back. */
    preview(tier: Tier) {
      const before = current.tier;
      apply(tier);
      return () => apply(before);
    },
    /** Call once per display frame with the raw elapsed seconds. */
    frame(elapsed: number) {
      if (locked) return;
      // Paused, hidden, or one long hitch: this says nothing about the drawing speed.
      if (elapsed < 0.004 || elapsed > 0.5 || !document.hasFocus()) return;
      if (rest > 0) {
        rest -= elapsed;
        return;
      }
      frames++;
      sum += elapsed;
      if (elapsed > LATE) late++;
      if (late < TOO_LATE && frames < WINDOW) return;
      const average = sum / frames,
        bad = late >= TOO_LATE;
      if (!bad) {
        settle(0);
        return;
      }
      trouble ??= { tier: current.tier, average };
      const place = ORDER.indexOf(current.tier);
      if (place > 0) {
        failed = current.tier;
        change(ORDER[place - 1]);
        return;
      }
      if (cut < SHARPNESS.length - 1) {
        cut++;
        settle(1);
        remember();
        return;
      }
      // Simplest picture, same steady beat as before: the screen itself runs slowly (battery saver).
      // Simplifying did not help, so go back to a good-looking tier once and stay there.
      const capped =
        average > trouble.average * 0.93 && average > 0.031 && average < 0.036;
      if (capped && trouble.tier !== "low") {
        failed = null;
        cut = 0;
        change("mid");
      }
      locked = true;
    },
    /** True while a measured frame could still change the tier for the better. */
    get unproven() {
      const { tier } = current;
      return (
        !locked &&
        options.canPost &&
        tier !== "high" &&
        tries < PROOF_TRIES &&
        !failed
      );
    },
    /** Judges one battle frame of the current tier, in GPU milliseconds. `raise` = the garage is in view. */
    prove(ms: number, raise: boolean) {
      tries++;
      const { tier } = current,
        place = ORDER.indexOf(tier);
      if (ms > TIGHT) {
        if (tier === "low") {
          cut = Math.min(cut + 1, SHARPNESS.length - 1);
          remember();
        } else {
          failed = tier;
          change(ORDER[place - 1]);
        }
      } else if (raise && tier !== "high" && ms * NEXT_COST[tier] < ROOMY)
        change(ORDER[place + 1]);
    },
  };
}

const FRESH_PRESS_MS = 500;

export function canPressAgain(fellAt: number | null, pressedAt: number) {
  return fellAt === null || pressedAt - fellAt >= FRESH_PRESS_MS;
}

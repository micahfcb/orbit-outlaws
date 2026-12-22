/** Render counts per component, for the measuring probe only. */
export const renders: Record<string, number> = {};
export function counted(name: string) {
  renders[name] = (renders[name] ?? 0) + 1;
}
